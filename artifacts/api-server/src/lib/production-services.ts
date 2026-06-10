import { sha256, randomBytes } from "./crypto-utils.js";

const MASTER_SECRET = process.env["BHARATVOTE_MASTER_SECRET"] ?? process.env["ELECTION_SECRET"] ?? "dev-secret";

export function requireProductionConfig() {
  const required = [
    "PRODUCTION_DATABASE_URL",
    "HSM_SIGNING_KEY_ID",
    "HSM_NULLIFIER_KEY_ID",
    "IDENTITY_PROVIDER_URL",
    "BULLETIN_BOARD_URL",
    "EDGE_WAF_PROVIDER",
  ];
  const missing = required.filter((key) => !process.env[key]);
  return { ready: missing.length === 0, missing, required };
}

async function signWithHsm(payload: unknown) {
  if (process.env["HSM_SIGNING_URL"]) {
    const keyId = process.env["HSM_SIGNING_KEY_ID"];
    if (!keyId) throw new Error("HSM_SIGNING_KEY_ID is required in production");
    const response = await fetch(process.env["HSM_SIGNING_URL"], {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env["HSM_SIGNING_TOKEN"] ?? ""}`,
      },
      body: JSON.stringify({ keyId, payload }),
    });
    if (!response.ok) throw new Error("HSM signing failed");
    return response.json();
  }
  return {
    mode: "local-dev-placeholder",
    keyId: process.env["HSM_SIGNING_KEY_ID"] ?? "local-dev-signing-key",
    signature: sha256(`${MASTER_SECRET}:${JSON.stringify(payload)}`),
  };
}

export async function verifyNationalIdentity({
  voterIdOfficial,
  identityProofToken,
}: {
  voterIdOfficial: string;
  identityProofToken: string;
}) {
  if (!process.env["IDENTITY_PROVIDER_URL"]) {
    return {
      mode: "local-dev-placeholder",
      verified: Boolean(voterIdOfficial && identityProofToken),
      provider: "dev",
    };
  }
  const response = await fetch(process.env["IDENTITY_PROVIDER_URL"], {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${process.env["IDENTITY_PROVIDER_TOKEN"] ?? ""}`,
    },
    body: JSON.stringify({ voterIdOfficial, identityProofToken }),
  });
  if (!response.ok) throw new Error("Identity provider verification failed");
  return response.json() as Promise<{ verified: boolean; provider: string }>;
}

export async function publishBulletinBoardEntry(entry: Record<string, unknown>) {
  const payload = {
    ...entry,
    published_at: new Date().toISOString(),
    entry_hash: sha256(JSON.stringify(entry)),
  };
  const signed = await signWithHsm(payload);

  if (!process.env["BULLETIN_BOARD_URL"]) {
    return {
      mode: "local-dev-placeholder",
      payload,
      entry_hash: payload.entry_hash,
      published_at: payload.published_at,
      signature: (signed as { signature: string }).signature,
    };
  }

  const response = await fetch(process.env["BULLETIN_BOARD_URL"], {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${process.env["BULLETIN_BOARD_TOKEN"] ?? ""}`,
    },
    body: JSON.stringify({ payload, signature: (signed as { signature: string }).signature }),
  });
  if (!response.ok) throw new Error("Bulletin board publication failed");
  return response.json();
}

export const productionReadinessMatrix = [
  {
    feature: "Storage Engine",
    area: "Storage Engine",
    currentPrototype: "In-memory store",
    current: "In-memory store",
    globalProductionRequirement: "Replicated/Clustered PostgreSQL",
    needed: "Replicated/Clustered PostgreSQL",
    status: "Not Ready",
    vulnerability: "High-frequency concurrent voting can cause data loss on restart.",
    productionReplacement: "Deploy a partitioned, replicated PostgreSQL-compatible database.",
    milestone: "Month 1 - Infrastructure Transition",
  },
  {
    feature: "Secret Management",
    area: "Secret Management",
    currentPrototype: "Local .env variables",
    current: "Local .env variables",
    globalProductionRequirement: "Hardware Security Module (HSM)",
    needed: "Hardware Security Module (HSM)",
    status: "Not Ready",
    vulnerability: "Application-memory or environment-based signing secrets can be exposed.",
    productionReplacement: "Connect signWithHsm to AWS CloudHSM, Google Cloud KMS, or Azure Managed HSM.",
    milestone: "Month 1 - Infrastructure Transition",
  },
  {
    feature: "Identity / KYC",
    area: "Identity / KYC",
    currentPrototype: "Mock text input fields",
    current: "Mock text input fields",
    globalProductionRequirement: "Official Government Identity API",
    needed: "Official Government Identity API",
    status: "Not Ready",
    vulnerability: "Mock identity tokens do not prevent scripted fake registrations.",
    productionReplacement: "Integrate verifyNationalIdentity with official government identity gateways.",
    milestone: "Month 2 - Security Hardening",
  },
  {
    feature: "Voter Privacy",
    area: "Voter Privacy",
    currentPrototype: "Internal DB separation",
    current: "Internal DB separation",
    globalProductionRequirement: "Zero-Knowledge Proofs (ZKP)",
    needed: "Zero-Knowledge Proofs (ZKP)",
    status: "Not Ready",
    vulnerability: "Database administrators could correlate voter logs, timestamps, and ballot records.",
    productionReplacement: "Replace placeholder proof checks with a compiled ZKP circuit.",
    milestone: "Month 2 - Security Hardening",
  },
  {
    feature: "Audit Log Transparency",
    area: "Audit Log Transparency",
    currentPrototype: "Local append-only log",
    current: "Local append-only log",
    globalProductionRequirement: "Immutable Public Bulletin Board",
    needed: "Immutable Public Bulletin Board",
    status: "Not Ready",
    vulnerability: "Local audit evidence can be rewritten without giving independent observers a trusted baseline.",
    productionReplacement: "Publish chained audit hashes to an immutable transparency log such as Sigstore.",
    milestone: "Month 3 - Auditing & Load Testing",
  },
  {
    feature: "Infrastructure Scalability",
    area: "Infrastructure Scalability",
    currentPrototype: "Single Node.js process",
    current: "Single Node.js process",
    globalProductionRequirement: "Distributed Edge API + WAF/DDoS Shield",
    needed: "Distributed Edge API + WAF/DDoS Shield",
    status: "Not Ready",
    vulnerability: "A single process cannot survive regional outages or peak national voting load.",
    productionReplacement: "Deploy replicated API services behind an enterprise WAF and DDoS protection.",
    milestone: "Month 3 - Auditing & Load Testing",
  },
];

export const productionRoadmap = [
  {
    month: "Month 1",
    title: "Infrastructure Transition",
    work: [
      "Replace in-memory store with a high-availability PostgreSQL-compatible database.",
      "Add a production connection pooler such as PgBouncer.",
      "Connect signing and nullifier operations to a Cloud KMS/HSM provider.",
    ],
  },
  {
    month: "Month 2",
    title: "Security Hardening",
    work: [
      "Integrate official identity gateway APIs.",
      "Enforce real WebAuthn/FIDO2 device-bound authentication.",
      "Compile and verify ZK proofs or deploy a blind-signature ballot authorization protocol.",
    ],
  },
  {
    month: "Month 3",
    title: "Auditing & Load Testing",
    work: [
      "Deploy the read-only public bulletin board.",
      "Put APIs behind a WAF and DDoS shield.",
      "Run high-concurrency stress tests and election-day failure drills.",
    ],
  },
];
