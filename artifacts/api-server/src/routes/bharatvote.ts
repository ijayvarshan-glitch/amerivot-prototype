import { Router, type Request, type Response } from "express";
import type { IRouter } from "express";
import {
  getElections as dbGetElections,
  insertElection,
  findVoterByOfficialId,
  listVoters,
  insertVoter,
  updateVoterReceipt,
  listVotes,
  findVoteByNullifier,
  insertVote,
  listAudit,
  lastAudit,
  insertAudit,
  saveSession,
  getSession as dbGetSession,
  deleteSession,
  insertOtp,
  findLatestOtp,
  markOtpUsed,
  insertBulletinEntry,
  listBulletinEntries,
  type Voter,
  type Election,
  type AuditRecord,
} from "../lib/store.js";
import {
  encryptField,
  decryptField,
  hashPassword,
  verifyPassword,
  hmac,
  hashOtp,
  generateOtp,
  createAuditHash,
  createAuditSignature,
  randomBytes,
  randomUUID,
  merkleRoot,
  sha256,
  KEY_VERSION,
  timingSafeEqual,
} from "../lib/crypto-utils.js";
import {
  createEligibilityProofRequest,
  verifyEligibilityProofPlaceholder,
  createBallotSecrecyCommitment,
} from "../lib/zero-knowledge.js";
import {
  requireMfaPolicy,
  createWebAuthnRegistrationOptions,
  createWebAuthnAuthenticationOptions,
  verifyWebAuthnResponsePlaceholder,
} from "../lib/production-auth.js";
import {
  requireProductionConfig,
  verifyNationalIdentity,
  publishBulletinBoardEntry,
  productionReadinessMatrix,
  productionRoadmap,
} from "../lib/production-services.js";
import { productionComponents } from "../lib/production-components.js";
import { firebaseStatus, syncSnapshotToFirebase } from "../lib/firebase.js";

const router: IRouter = Router();

// ── CONFIG ───────────────────────────────────────────────────────────────────
const SESSION_TTL_MS = 20 * 60 * 1000;
const AUTH_CENTER = {
  latitude: Number(process.env["AUTH_CENTER_LAT"] ?? 38.9072),
  longitude: Number(process.env["AUTH_CENTER_LNG"] ?? -77.0369),
};
const LOCATION_RADIUS_METERS = Number(process.env["LOCATION_RADIUS_METERS"] ?? 100000);

const admins = new Map<string, string>([
  ["director@amerivote.gov", hashPassword("Admin#Secure2026")],
]);

const rateBuckets = new Map<string, number[]>();
const locationWarnings = new Map<string, number>();

// ── SEED DATA ────────────────────────────────────────────────────────────────
function toConstituencyId(value: string): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function bootstrapData() {
  if (dbGetElections().length === 0) {
    insertElection({
      id: "us-midterm-2026-demo",
      title: "2026 U.S. Midterm Primary Election",
      start_at: "2026-05-01T12:00:00.000Z",
      end_at: "2026-12-31T23:59:00.000Z",
      status: "Live",
      constituencies: ["California 12th District", "Texas 7th District", "New York 14th District"],
      candidates: [
        { id: "c1", name: "Margaret Collins", party: "Democratic Party", symbol: "D" },
        { id: "c2", name: "Robert Hargrove", party: "Republican Party", symbol: "R" },
        { id: "c3", name: "Diana Chen", party: "Independent Alliance", symbol: "I" },
      ],
    });
  }
  if (listVoters().length > 0) return;
  const seed: [string, string, string, string, string][] = [
    ["VTR-100001", "James Carter", "California 12th District", "james@example.com", "Vote@100001"],
    ["VTR-100002", "Sarah Mitchell", "Texas 7th District", "sarah@example.com", "Vote@100002"],
    ["VTR-100003", "David Thompson", "New York 14th District", "david@example.com", "Vote@100003"],
  ];
  for (const [id, name, constituency, email, password] of seed) {
    const voter: Voter = {
      id,
      voter_id_official: id,
      name,
      constituency,
      constituency_id: toConstituencyId(constituency),
      email,
      passwordHash: hashPassword(password),
      authLevel: "password+otp+device",
      kycStatus: "verified",
      is_verified: true,
      disabled: false,
      createdAt: new Date().toISOString(),
    };
    insertVoter(protectVoter(voter));
  }
}

bootstrapData();

// ── HELPERS ──────────────────────────────────────────────────────────────────
function protectVoter(voter: Voter): Voter {
  return {
    ...voter,
    name: encryptField(voter.name) as string,
    email: encryptField(voter.email) as string,
    passwordHash: encryptField(voter.passwordHash) as string,
  };
}

function unprotectVoter(voter: Voter): Voter {
  return {
    ...voter,
    name: decryptField(voter.name) as string,
    email: decryptField(voter.email) as string,
    passwordHash: decryptField(voter.passwordHash) as string,
  };
}

function getVoters(): Voter[] {
  return listVoters().map(unprotectVoter);
}

function publicElection(election: Election) {
  return {
    id: election.id,
    title: election.title,
    start_at: election.start_at,
    end_at: election.end_at,
    status: election.status,
    candidates: election.candidates.map(({ id, name, party, symbol }) => ({ id, name, party, symbol })),
  };
}

function tallyVotes() {
  const votes = listVotes();
  const result: Record<string, Record<string, number>> = {};
  for (const election of dbGetElections()) {
    result[election.id] = Object.fromEntries(election.candidates.map((c) => [c.id, 0]));
  }
  for (const vote of votes) {
    if (result[vote.electionId] && vote.accepted) result[vote.electionId][vote.candidateId]++;
  }
  return result;
}

function requireRateLimit(req: Request, key: string, limit: number, windowMs: number): boolean {
  const bucketKey = `${req.ip}:${key}`;
  const now = Date.now();
  const hits = (rateBuckets.get(bucketKey) ?? []).filter((t) => now - t < windowMs);
  hits.push(now);
  rateBuckets.set(bucketKey, hits);
  return hits.length <= limit;
}

function requireCsrf(req: Request, session: ReturnType<typeof dbGetSession>): boolean {
  const supplied = Buffer.from(String(req.headers["x-csrf-token"] ?? ""));
  const expected = Buffer.from(session?.csrf ?? "");
  return supplied.length > 0 && supplied.length === expected.length && timingSafeEqual(supplied.toString(), expected.toString());
}

function parseSid(req: Request): string | null {
  const raw = req.cookies?.["bv_session"] as string | undefined;
  if (!raw) return null;
  try { return decodeURIComponent(raw); } catch { return null; }
}

function getSessionFromReq(req: Request) {
  const sid = parseSid(req);
  if (!sid) return null;
  const session = dbGetSession(sid, Date.now());
  if (!session) return null;
  return { ...session, sid };
}

function createSession(res: Response, subject: Record<string, unknown>) {
  const sid = randomBytes(32).toString("base64url");
  const csrf = randomBytes(24).toString("base64url");
  const session = { ...subject, csrf, expiresAt: Date.now() + SESSION_TTL_MS };
  saveSession(sid, session as Parameters<typeof saveSession>[1]);
  res.cookie("bv_session", encodeURIComponent(sid), {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
  return session;
}

function destroySession(req: Request, res: Response) {
  const sid = parseSid(req);
  if (sid) deleteSession(sid);
  res.cookie("bv_session", "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
}

function getPublicSession(session: ReturnType<typeof getSessionFromReq>) {
  if (!session) return { authenticated: false };
  return {
    authenticated: true,
    role: session.role,
    csrf: session.csrf,
    ...(session.role === "voter" ? {
      voterId: session.voterId,
      voterIdOfficial: session.voterIdOfficial ?? session.voterId,
      name: session.name,
      constituency: session.constituency,
      constituencyId: session.constituencyId,
      kycStatus: session.kycStatus,
      isVerified: session.isVerified,
    } : {}),
  };
}

function doAudit(
  action: string,
  voterId: string,
  details: unknown,
  req: Request
) {
  const timestamp = new Date().toISOString();
  const ipAddress = req.ip ?? "unknown";
  const previous = lastAudit();
  const record: Omit<AuditRecord, "audit_hash" | "signature"> = {
    id: randomUUID(),
    timestamp,
    action,
    ip_address: ipAddress,
    voter_id: voterId,
    type: action,
    actor: voterId,
    details,
    ip: ipAddress,
    ua: req.headers["user-agent"] ?? "unknown",
    at: timestamp,
    prev_hash: previous?.audit_hash ?? null,
    key_version: KEY_VERSION,
  };
  const signedPayload = JSON.stringify({
    id: record.id,
    timestamp: record.timestamp,
    action: record.action,
    ip_address: record.ip_address,
    voter_id: record.voter_id,
    details: record.details,
    prev_hash: record.prev_hash,
  });
  const auditHash = createAuditHash(signedPayload);
  const signature = createAuditSignature(auditHash);
  insertAudit({ ...record, audit_hash: auditHash, signature } as AuditRecord);
}

async function createOtp({ purpose, recipient, subjectId }: { purpose: string; recipient: string; subjectId: string }) {
  const otp = generateOtp();
  let deliveryStatus = "dev_console";
  if (process.env["OTP_WEBHOOK_URL"]) {
    const response = await fetch(process.env["OTP_WEBHOOK_URL"], {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(process.env["OTP_WEBHOOK_TOKEN"] ? { authorization: `Bearer ${process.env["OTP_WEBHOOK_TOKEN"]}` } : {}),
      },
      body: JSON.stringify({ purpose, recipient, otp }),
    });
    if (!response.ok) throw new Error("OTP delivery provider failed");
    deliveryStatus = "webhook_sent";
  } else {
    console.log(`[AmeriVote OTP] ${purpose} for ${recipient}: ${otp}`);
  }
  insertOtp({
    id: randomUUID(),
    purpose,
    recipient,
    subject_id: subjectId,
    otp_hash: hashOtp(otp),
    expires_at: Date.now() + 5 * 60 * 1000,
    created_at: Date.now(),
    delivery_status: deliveryStatus,
  });
  return { deliveryStatus, devCode: deliveryStatus === "dev_console" ? otp : undefined };
}

function verifyOtp({ purpose, subjectId, otp }: { purpose: string; subjectId: string; otp: string }): boolean {
  const record = findLatestOtp(purpose, subjectId, Date.now());
  if (!record) return false;
  const ok = timingSafeEqual(record.otp_hash, hashOtp(otp));
  if (ok) markOtpUsed(record.id, Date.now());
  return ok;
}

async function publishObserverEntry(entry: Record<string, unknown>) {
  const result = await publishBulletinBoardEntry(entry) as {
    payload?: Record<string, unknown>;
    entry_hash?: string;
    signature?: string;
    published_at?: string;
  };
  const payload = result.payload ?? entry;
  const record = {
    id: randomUUID(),
    type: String(entry.type),
    entry: payload,
    entry_hash: result.entry_hash ?? sha256(JSON.stringify(payload)),
    signature: result.signature ?? "external-bulletin-board",
    published_at: result.published_at ?? new Date().toISOString(),
  };
  insertBulletinEntry(record);
  return record;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(toRad(lat2 - lat1) / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function observerPackage() {
  const elections = dbGetElections().map(publicElection);
  const votes = listVotes();
  const receipts = votes.filter((v) => v.accepted).map((v) => v.receiptHash).sort();
  const auditLog = listAudit(100);
  const bulletinEntries = listBulletinEntries(100);
  return {
    generated_at: new Date().toISOString(),
    elections,
    public_tally: tallyVotes(),
    accepted_receipt_hashes: receipts,
    receipt_merkle_root: merkleRoot(receipts),
    audit_head: auditLog[0]?.audit_hash ?? null,
    bulletin_entries: bulletinEntries,
    verification_steps: [
      "Confirm the election manifest appears before accepted ballot receipts.",
      "Rebuild the receipt Merkle root from accepted_receipt_hashes.",
      "Compare the public tally with accepted receipts after polls close.",
      "Trace audit_head through signed audit records during certification.",
    ],
  };
}

// ── PUBLIC ROUTES ────────────────────────────────────────────────────────────
router.get("/session", (req: Request, res: Response) => {
  res.json(getPublicSession(getSessionFromReq(req)));
});

router.get("/elections", (_req: Request, res: Response) => {
  res.json({ elections: dbGetElections(), tally: tallyVotes() });
});

router.get("/public-tally", (req: Request, res: Response) => {
  const electionId = req.query["electionId"] as string | undefined;
  const election = dbGetElections().find((e) => e.id === electionId) ?? dbGetElections()[0];
  if (!election) return res.status(404).json({ error: "Election not found" });
  const unlockAt = new Date(election.end_at).getTime();
  const unlocked = Date.now() >= unlockAt || election.status === "Closed";
  if (!unlocked) {
    return res.status(423).json({ locked: true, unlock_at: election.end_at, election: publicElection(election) });
  }
  return res.json({ locked: false, election: publicElection(election), tally: tallyVotes()[election.id] ?? {} });
});

router.get("/public-observer-package", (_req: Request, res: Response) => {
  res.json(observerPackage());
});

router.get("/production/readiness", (_req: Request, res: Response) => {
  res.json({
    matrix: productionReadinessMatrix,
    roadmap: productionRoadmap,
    productionConfig: requireProductionConfig(),
  });
});

router.get("/production/components", (_req: Request, res: Response) => {
  res.json({
    components: productionComponents,
    summary: {
      total: productionComponents.length,
      needed: productionComponents.filter((c) => c.status === "Needed").length,
      partiallyReady: productionComponents.filter((c) => c.status === "Partially Ready").length,
    },
  });
});

router.get("/auth/webauthn/options", (req: Request, res: Response) => {
  const session = getSessionFromReq(req);
  res.json({
    mode: "authentication",
    ...(session ? { mfa: requireMfaPolicy(session as Parameters<typeof requireMfaPolicy>[0]) } : {}),
    options: createWebAuthnAuthenticationOptions(),
  });
});

// ── OTP ──────────────────────────────────────────────────────────────────────
router.post("/otp/request", async (req: Request, res: Response) => {
  if (!requireRateLimit(req, "otp-request", 6, 60_000)) {
    return res.status(429).json({ error: "Too many OTP requests" });
  }
  const body = req.body as Record<string, unknown>;
  const purpose = String(body.purpose ?? "");
  if (!["voter_login", "admin_login", "voter_registration"].includes(purpose)) {
    return res.status(400).json({ error: "Invalid OTP purpose" });
  }
  let recipient = String(body.recipient ?? "").trim();
  let subjectId = recipient;

  if (purpose === "voter_login") {
    const voter = findVoterByOfficialId(String(body.voterId ?? ""));
    if (!voter) return res.status(404).json({ error: "Voter not found" });
    const safeVoter = unprotectVoter(voter);
    recipient = safeVoter.email;
    subjectId = safeVoter.voter_id_official;
  }
  if (purpose === "admin_login") {
    const email = String(body.email ?? "").toLowerCase();
    if (!admins.has(email)) return res.status(404).json({ error: "Admin not found" });
    recipient = email;
    subjectId = email;
  }
  try {
    const result = await createOtp({ purpose, recipient, subjectId });
    return res.status(201).json({ ok: true, deliveryStatus: result.deliveryStatus, devCode: result.devCode });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

// ── VOTER REGISTRATION ───────────────────────────────────────────────────────
router.post("/register/voter", async (req: Request, res: Response) => {
  if (!requireRateLimit(req, "voter-registration", 5, 60_000)) {
    return res.status(429).json({ error: "Too many registration attempts" });
  }
  const body = req.body as Record<string, unknown>;
  const voterId = String(body.voter_id_official ?? "").trim().toUpperCase();
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!voterId || !email || !body.name || !body.password || !body.constituency_id) {
    return res.status(400).json({ error: "All voter registration fields are required" });
  }
  if (!verifyOtp({ purpose: "voter_registration", subjectId: email, otp: String(body.otp ?? "") })) {
    return res.status(401).json({ error: "Invalid or expired registration OTP" });
  }
  if (findVoterByOfficialId(voterId)) return res.status(409).json({ error: "Voter already registered" });

  try {
    const identity = await verifyNationalIdentity({
      voterIdOfficial: voterId,
      identityProofToken: String(body.identity_proof_token ?? body.otp ?? ""),
    });
    const voter: Voter = {
      id: voterId,
      voter_id_official: voterId,
      name: String(body.name).trim(),
      constituency: String(body.constituency ?? body.constituency_id).trim(),
      constituency_id: toConstituencyId(String(body.constituency_id)),
      email,
      passwordHash: hashPassword(String(body.password)),
      authLevel: "password+otp",
      kycStatus: identity.verified ? "verified" : "pending",
      is_verified: Boolean(identity.verified),
      disabled: false,
      createdAt: new Date().toISOString(),
    };
    insertVoter(protectVoter(voter));
    const webauthn = createWebAuthnRegistrationOptions(voter);
    doAudit("voter_registration", voter.voter_id_official, {
      constituency_id: voter.constituency_id,
      identity_provider: identity.provider ?? "dev",
      result: "created",
    }, req);
    return res.status(201).json({
      ok: true,
      voter: { voter_id_official: voter.voter_id_official, is_verified: voter.is_verified, constituency_id: voter.constituency_id },
      mfa: requireMfaPolicy(voter),
      webauthnRegistrationOptions: webauthn,
    });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

// ── AUTH ─────────────────────────────────────────────────────────────────────
router.post("/auth/voter", async (req: Request, res: Response) => {
  if (!requireRateLimit(req, "voter-login", 7, 60_000)) {
    return res.status(429).json({ error: "Too many attempts" });
  }
  const body = req.body as Record<string, unknown>;
  const rawId = String(body.voterId ?? "").trim().toUpperCase();
  if (!rawId || !body.password) return res.status(400).json({ error: "Voter ID and password are required" });

  let voter = getVoters().find((v) => v.voter_id_official === rawId || v.id === rawId) ?? null;

  // Auto-register in demo mode
  if (!voter) {
    const names = ["Aarav Singh", "Priya Nair", "Rohan Mehta", "Ananya Iyer", "Vikram Sharma",
      "Kavya Reddy", "Arjun Patel", "Sneha Gupta", "Devansh Joshi", "Pooja Verma"];
    const constituencies = ["delhi-central", "mumbai-north", "bengaluru-south"];
    const randomName = names[Math.floor(Math.random() * names.length)];
    const randomConstituency = constituencies[Math.floor(Math.random() * constituencies.length)];
    voter = {
      id: rawId,
      voter_id_official: rawId,
      name: randomName,
      constituency: randomConstituency,
      constituency_id: randomConstituency,
      email: `${rawId.toLowerCase().replace(/[^a-z0-9]/g, "")}@amerivote.gov`,
      passwordHash: hashPassword(String(body.password)),
      authLevel: "password+otp",
      kycStatus: "verified",
      is_verified: true,
      disabled: false,
      createdAt: new Date().toISOString(),
    };
    insertVoter(protectVoter(voter));
    doAudit("auto_register", rawId, { result: "created", name: randomName }, req);
  }

  if (voter.disabled || !verifyPassword(String(body.password ?? ""), voter.passwordHash)) {
    doAudit("login", rawId, { role: "voter", result: "failed" }, req);
    return res.status(401).json({ error: "Invalid voter credentials" });
  }

  const session = createSession(res, {
    role: "voter",
    voterId: voter.id,
    voterIdOfficial: voter.voter_id_official,
    name: voter.name,
    constituency: voter.constituency,
    constituencyId: voter.constituency_id,
    kycStatus: voter.kycStatus,
    isVerified: voter.is_verified,
  });
  doAudit("login", voter.voter_id_official, { role: "voter", result: "success" }, req);
  return res.json(getPublicSession({ ...session, sid: "" }));
});

router.post("/auth/admin", async (req: Request, res: Response) => {
  if (!requireRateLimit(req, "admin-login", 5, 60_000)) {
    return res.status(429).json({ error: "Too many attempts" });
  }
  const body = req.body as Record<string, unknown>;
  const adminEmail = String(body.email ?? "").toLowerCase();
  const stored = admins.get(adminEmail);
  if (!stored || !verifyPassword(String(body.password ?? ""), stored) ||
    !verifyOtp({ purpose: "admin_login", subjectId: adminEmail, otp: String(body.otp ?? "") })) {
    doAudit("login", String(body.email ?? "unknown"), { role: "admin", result: "failed" }, req);
    return res.status(401).json({ error: "Invalid admin credentials or OTP" });
  }
  const session = createSession(res, { role: "admin", email: adminEmail });
  doAudit("login", adminEmail, { role: "admin", result: "success" }, req);
  return res.json(getPublicSession({ ...session, sid: "" }));
});

router.post("/auth/logout", (req: Request, res: Response) => {
  const session = getSessionFromReq(req);
  if (session) {
    doAudit("logout", String(session.voterIdOfficial ?? session.voterId ?? session.email ?? ""), { role: session.role }, req);
  }
  destroySession(req, res);
  res.json({ ok: true });
});

router.post("/auth/webauthn/verify", (req: Request, res: Response) => {
  const result = verifyWebAuthnResponsePlaceholder(req.body);
  res.status(result.verified ? 200 : 400).json(result);
});

// ── GPS LOCATION VERIFICATION ────────────────────────────────────────────────
router.post("/verify-location", (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown>;
  const { userId, latitude, longitude } = body;
  if (!userId || latitude == null || longitude == null) {
    return res.status(400).json({ error: "userId, latitude and longitude required" });
  }
  const distance = haversineMeters(
    AUTH_CENTER.latitude,
    AUTH_CENTER.longitude,
    Number(latitude),
    Number(longitude)
  );
  const withinRadius = distance <= LOCATION_RADIUS_METERS;
  const count = locationWarnings.get(String(userId)) ?? 0;
  if (withinRadius) {
    const next = count + 1;
    locationWarnings.set(String(userId), next);
    return res.json({ withinRadius: true, warning: `Check-in ${next}: inside authorised area.`, count: next });
  }
  locationWarnings.set(String(userId), 0);
  return res.json({ withinRadius: false, warning: "Outside authorised polling area.", distanceMeters: Math.round(distance) });
});

// ── AUTHENTICATED ROUTES ─────────────────────────────────────────────────────
router.use((req: Request, res: Response, next): void => {
  const session = getSessionFromReq(req);
  if (!session) { res.status(401).json({ error: "Authentication required" }); return; }
  if (req.method !== "GET" && !requireCsrf(req, session)) {
    res.status(403).json({ error: "CSRF validation failed" }); return;
  }
  (req as Request & { bvSession: typeof session }).bvSession = session;
  next();
});

// ── VOTE ─────────────────────────────────────────────────────────────────────
router.post("/vote", async (req: Request, res: Response) => {
  const session = (req as Request & { bvSession: ReturnType<typeof getSessionFromReq> }).bvSession;
  if (session?.role !== "voter") return res.status(403).json({ error: "Only voters can cast ballots" });

  const body = req.body as Record<string, unknown>;
  const election = dbGetElections().find((e) => e.id === body.electionId && e.status === "Live");
  const candidate = election?.candidates.find((c) => c.id === body.candidateId);
  if (!election || !candidate) return res.status(400).json({ error: "Invalid election or candidate" });
  if (body.confirmation !== "I CONFIRM") return res.status(400).json({ error: "Type I CONFIRM before casting" });
  if (!requireRateLimit(req, `vote:${session.voterId}`, 8, 60_000)) {
    return res.status(429).json({ error: "Too many vote attempts. Wait one minute and try again." });
  }
  doAudit("vote_attempt", String(session.voterIdOfficial ?? session.voterId ?? ""), {
    electionId: election.id, candidateId: candidate.id, result: "started",
  }, req);

  const nullifier = hmac(`${election.id}:${session.voterId}`);
  const eligibilityProofRequest = createEligibilityProofRequest({
    electionId: election.id,
    voterIdOfficial: String(session.voterIdOfficial ?? session.voterId ?? ""),
    constituencyId: String(session.constituencyId ?? ""),
  });
  const eligibilityProof = verifyEligibilityProofPlaceholder({
    proof: String(body.zeroKnowledgeProof ?? "local-demo-proof"),
    publicInputs: eligibilityProofRequest.publicInputs,
  });
  if (!eligibilityProof.verified) return res.status(403).json({ error: "Eligibility proof verification failed" });

  const existing = findVoteByNullifier(nullifier);
  if (existing) {
    doAudit("vote_attempt", String(session.voterIdOfficial ?? session.voterId ?? ""), {
      electionId: election.id, result: "double_vote_blocked",
    }, req);
    return res.status(409).json({ error: "This voter has already cast a ballot in this election" });
  }

  const receipt = randomBytes(18).toString("base64url");
  const vote = {
    id: randomUUID(),
    electionId: election.id,
    candidateId: candidate.id,
    constituency: String(session.constituency ?? ""),
    constituency_id: String(session.constituencyId ?? ""),
    nullifier,
    receiptHash: hmac(receipt),
    accepted: true,
    at: new Date().toISOString(),
  };
  insertVote(vote);
  updateVoterReceipt(String(session.voterId ?? ""), vote.receiptHash, new Date().toISOString());

  const ballotCommitment = createBallotSecrecyCommitment({
    electionId: election.id,
    candidateId: candidate.id,
    receiptHash: vote.receiptHash,
  });
  const bulletinEntry = await publishObserverEntry({
    type: "accepted_ballot_receipt",
    election_id: election.id,
    receipt_hash: vote.receiptHash,
    ballot_commitment: ballotCommitment.ballot_commitment,
    constituency_id: vote.constituency_id,
    cast_at: vote.at,
  });
  doAudit("vote_attempt", String(session.voterIdOfficial ?? session.voterId ?? ""), {
    electionId: election.id, receiptHash: vote.receiptHash, result: "accepted",
  }, req);

  return res.status(201).json({
    ok: true,
    receipt,
    receiptHash: vote.receiptHash,
    zeroKnowledge: { eligibilityProof, ballotCommitment },
    bulletinEntry,
  });
});

// ── ADMIN ROUTES ─────────────────────────────────────────────────────────────
router.get("/admin/overview", (req: Request, res: Response) => {
  const session = (req as Request & { bvSession: ReturnType<typeof getSessionFromReq> }).bvSession;
  if (session?.role !== "admin") return res.status(403).json({ error: "Admin access required" });
  const voters = getVoters();
  const votes = listVotes();
  const auditLog = listAudit(30);
  return res.json({
    voters: voters.map(({ passwordHash: _pw, ...safe }) => safe),
    votesAccepted: votes.filter((v) => v.accepted).length,
    tally: tallyVotes(),
    auditLog,
  });
});

router.post("/admin/elections", async (req: Request, res: Response) => {
  const session = (req as Request & { bvSession: ReturnType<typeof getSessionFromReq> }).bvSession;
  if (session?.role !== "admin") return res.status(403).json({ error: "Admin access required" });
  const body = req.body as Record<string, unknown>;
  const title = String(body.title ?? "").trim();
  const startAt = new Date(String(body.start_at ?? ""));
  const endAt = new Date(String(body.end_at ?? ""));
  if (!title || isNaN(startAt.getTime()) || isNaN(endAt.getTime()) || endAt <= startAt) {
    return res.status(400).json({ error: "Valid title, start_at, and end_at are required" });
  }
  const candidateNames = String(body.candidates ?? "").split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean);
  if (candidateNames.length < 2) return res.status(400).json({ error: "Add at least two candidates" });
  const constituencies = String(body.constituencies ?? "").split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean);
  const election: Election = {
    id: `election-${randomUUID()}`,
    title,
    start_at: startAt.toISOString(),
    end_at: endAt.toISOString(),
    status: body.status === "Closed" ? "Closed" : "Live",
    constituencies,
    candidates: candidateNames.map((name, index) => ({
      id: `candidate-${index + 1}-${randomUUID().slice(0, 8)}`,
      name,
      party: "Independent",
      symbol: `C${index + 1}`,
    })),
  };
  insertElection(election);
  doAudit("election_created", String(session.email ?? ""), { electionId: election.id, title: election.title }, req);
  await publishObserverEntry({ type: "election_manifest", election: publicElection(election), created_by: session.email ?? "" });
  return res.status(201).json({ ok: true, election });
});

router.get("/admin/firebase/status", (req: Request, res: Response) => {
  const session = (req as Request & { bvSession: ReturnType<typeof getSessionFromReq> }).bvSession;
  if (session?.role !== "admin") return res.status(403).json({ error: "Admin access required" });
  return res.json(firebaseStatus());
});

router.post("/admin/firebase/sync", async (req: Request, res: Response) => {
  const session = (req as Request & { bvSession: ReturnType<typeof getSessionFromReq> }).bvSession;
  if (session?.role !== "admin") return res.status(403).json({ error: "Admin access required" });
  const snapshot = {
    exportId: new Date().toISOString().replace(/[:.]/g, "-"),
    exportedAt: new Date().toISOString(),
    elections: dbGetElections().map(publicElection),
    votes: listVotes(),
    auditLog: listAudit(100),
    bulletinEntries: listBulletinEntries(100),
  };
  const result = await syncSnapshotToFirebase(snapshot);
  doAudit("firebase_sync", String(session.email ?? ""), { result: "success", ...result }, req);
  return res.json({ syncOk: true, ...result });
});

export default router;
