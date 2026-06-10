import { randomBytes } from "./crypto-utils.js";

export function requireMfaPolicy(user: { voter_id_official?: string; email?: string } | null) {
  return {
    required: true,
    factors: ["password", "otp", "webauthn"],
    user: user?.voter_id_official ?? user?.email ?? "unknown",
  };
}

export function createWebAuthnRegistrationOptions(user: {
  id?: string;
  voter_id_official?: string;
  email?: string;
  name?: string;
}) {
  const challenge = randomBytes(32).toString("base64url");
  return {
    rp: {
      name: "BharatVote",
      id: process.env["WEBAUTHN_RP_ID"] ?? "localhost",
    },
    user: {
      id: Buffer.from(user.id ?? user.voter_id_official ?? user.email ?? "").toString("base64url"),
      name: user.email ?? user.voter_id_official,
      displayName: user.name ?? user.email ?? user.voter_id_official,
    },
    challenge,
    pubKeyCredParams: [
      { type: "public-key", alg: -7 },
      { type: "public-key", alg: -257 },
    ],
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      residentKey: "preferred",
      userVerification: "required",
    },
    timeout: 60000,
    attestation: "direct",
  };
}

export function createWebAuthnAuthenticationOptions() {
  return {
    challenge: randomBytes(32).toString("base64url"),
    timeout: 60000,
    userVerification: "required",
    rpId: process.env["WEBAUTHN_RP_ID"] ?? "localhost",
  };
}

export function verifyWebAuthnResponsePlaceholder(response: unknown) {
  const r = response as { id?: string; response?: unknown } | null;
  return {
    verified: Boolean(r?.id && r?.response),
    mode: "placeholder-use-fido2-library-in-production",
  };
}
