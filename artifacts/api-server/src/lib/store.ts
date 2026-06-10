// In-memory data store for BharatVote

export interface Election {
  id: string;
  title: string;
  start_at: string;
  end_at: string;
  status: string;
  constituencies: string[];
  candidates: Candidate[];
}

export interface Candidate {
  id: string;
  name: string;
  party: string;
  symbol: string;
}

export interface Voter {
  id: string;
  voter_id_official: string;
  name: string;
  constituency: string;
  constituency_id: string;
  email: string;
  passwordHash: string;
  authLevel: string;
  kycStatus: string;
  is_verified: boolean;
  disabled: boolean;
  createdAt: string;
  lastReceiptHash?: string;
  updatedAt?: string;
}

export interface Vote {
  id: string;
  electionId: string;
  candidateId: string;
  constituency: string;
  constituency_id: string;
  nullifier: string;
  receiptHash: string;
  accepted: boolean;
  at: string;
}

export interface AuditRecord {
  id: string;
  timestamp: string;
  action: string;
  ip_address: string;
  voter_id: string;
  type: string;
  actor: string;
  details: unknown;
  ip: string;
  ua: string;
  at: string;
  prev_hash: string | null;
  key_version: string;
  audit_hash: string;
  signature: string;
}

export interface Session {
  role?: string;
  csrf: string;
  expiresAt: number;
  voterId?: string;
  voterIdOfficial?: string;
  name?: string;
  constituency?: string;
  constituencyId?: string;
  kycStatus?: string;
  isVerified?: boolean;
  email?: string;
  sid?: string;
}

export interface OtpRecord {
  id: string;
  purpose: string;
  recipient: string;
  subject_id: string;
  otp_hash: string;
  expires_at: number;
  created_at: number;
  delivery_status: string;
  used_at?: number;
}

export interface BulletinEntry {
  id: string;
  type: string;
  entry: unknown;
  entry_hash: string;
  signature: string;
  published_at: string;
}

const store = {
  elections: new Map<string, Election>(),
  voters: new Map<string, Voter>(),
  votes: new Map<string, Vote>(),
  auditLog: new Map<string, AuditRecord>(),
  sessions: new Map<string, Session>(),
  otps: new Map<string, OtpRecord>(),
  bulletinBoard: new Map<string, BulletinEntry>(),
};

// ── ELECTIONS ─────────────────────────────────────────────────────────────────
export function getElections(): Election[] {
  return [...store.elections.values()].sort((a, b) =>
    String(b.start_at).localeCompare(String(a.start_at))
  );
}

export function insertElection(election: Election): void {
  store.elections.set(String(election.id), election);
}

export function updateElectionStatus(id: string, status: string): void {
  const e = store.elections.get(String(id));
  if (e) { e.status = status; store.elections.set(String(id), e); }
}

// ── VOTERS ────────────────────────────────────────────────────────────────────
export function listVoters(): Voter[] {
  return [...store.voters.values()].sort((a, b) =>
    String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
  );
}

export function findVoterByOfficialId(voterId: string): Voter | null {
  return listVoters().find(v => v.voter_id_official === voterId || v.id === voterId) ?? null;
}

export function insertVoter(voter: Voter): void {
  const key = voter.voter_id_official || voter.id;
  store.voters.set(String(key), voter);
}

export function updateVoterReceipt(voterId: string, receiptHash: string, updatedAt: string): void {
  const voter = findVoterByOfficialId(voterId);
  if (!voter) return;
  voter.lastReceiptHash = receiptHash;
  voter.updatedAt = updatedAt;
  insertVoter(voter);
}

// ── VOTES ─────────────────────────────────────────────────────────────────────
export function listVotes(): Vote[] {
  return [...store.votes.values()].sort((a, b) =>
    String(b.at || "").localeCompare(String(a.at || ""))
  );
}

export function findVoteByNullifier(nullifier: string): Vote | null {
  return listVotes().find(v => v.nullifier === nullifier) ?? null;
}

export function insertVote(vote: Vote): void {
  store.votes.set(String(vote.id), vote);
}

// ── AUDIT ─────────────────────────────────────────────────────────────────────
export function listAudit(limit = 30): AuditRecord[] {
  return [...store.auditLog.values()]
    .sort((a, b) => String(b.timestamp || b.at || "").localeCompare(String(a.timestamp || a.at || "")))
    .slice(0, limit);
}

export function lastAudit(): AuditRecord | null {
  return listAudit(1)[0] ?? null;
}

export function insertAudit(record: AuditRecord): void {
  store.auditLog.set(String(record.id), record);
}

// ── SESSIONS ──────────────────────────────────────────────────────────────────
export function saveSession(sid: string, session: Session): void {
  store.sessions.set(sid, session);
}

export function getSession(sid: string, now: number): Session | null {
  const s = store.sessions.get(sid);
  return s && s.expiresAt >= now ? s : null;
}

export function deleteSession(sid: string): void {
  store.sessions.delete(sid);
}

export function cleanExpiredSessions(now: number): void {
  for (const [sid, session] of store.sessions.entries()) {
    if (session.expiresAt < now) store.sessions.delete(sid);
  }
}

// ── OTPS ──────────────────────────────────────────────────────────────────────
export function insertOtp(otp: OtpRecord): void {
  store.otps.set(String(otp.id), otp);
}

export function findLatestOtp(purpose: string, subjectId: string, now: number): OtpRecord | null {
  return [...store.otps.values()]
    .filter(o => o.purpose === purpose && o.subject_id === subjectId && !o.used_at && o.expires_at >= now)
    .sort((a, b) => b.created_at - a.created_at)[0] ?? null;
}

export function markOtpUsed(id: string, usedAt: number): void {
  const otp = store.otps.get(String(id));
  if (otp) { otp.used_at = usedAt; store.otps.set(String(id), otp); }
}

// ── BULLETIN BOARD ────────────────────────────────────────────────────────────
export function insertBulletinEntry(entry: BulletinEntry): void {
  store.bulletinBoard.set(String(entry.id), entry);
}

export function listBulletinEntries(limit = 50): BulletinEntry[] {
  return [...store.bulletinBoard.values()]
    .sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")))
    .slice(0, limit);
}
