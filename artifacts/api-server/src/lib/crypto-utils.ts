import crypto from "node:crypto";

const MASTER_SECRET = process.env["BHARATVOTE_MASTER_SECRET"] ?? process.env["ELECTION_SECRET"] ?? "change-this-before-production";
const ELECTION_SECRET = process.env["ELECTION_SECRET"] ?? "change-this-before-production";
export const KEY_VERSION = process.env["BHARATVOTE_KEY_VERSION"] ?? "v1";

function encryptionKey(version = KEY_VERSION): Buffer {
  return crypto.createHash("sha256").update(`${MASTER_SECRET}:${version}:field-encryption`).digest();
}

function signingKey(): Buffer {
  return crypto.createHash("sha256").update(`${MASTER_SECRET}:${KEY_VERSION}:audit-signing`).digest();
}

function isEncrypted(value: string): boolean {
  return typeof value === "string" && value.startsWith("enc:");
}

export function encryptField(value: string | undefined | null): string | undefined | null {
  if (value === undefined || value === null || isEncrypted(value)) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:${KEY_VERSION}:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptField(value: string | undefined | null): string | undefined | null {
  if (!value || !isEncrypted(value)) return value;
  const parts = value.split(":");
  const [, version, iv, tag, encrypted] = parts;
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(version), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "base64url")),
    decipher.final()
  ]).toString("utf8");
}

export function hashPassword(password: string, salt = crypto.randomBytes(16).toString("hex")): string {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expected] = stored.split(":");
  const actual = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(Buffer.from(expected, "hex"), actual);
}

export function hmac(value: string): string {
  return crypto.createHmac("sha256", ELECTION_SECRET).update(value).digest("hex");
}

export function hashOtp(otp: string): string {
  return crypto.createHmac("sha256", MASTER_SECRET).update(String(otp)).digest("hex");
}

export function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function createAuditHash(signedPayload: string): string {
  return crypto.createHash("sha256").update(signedPayload).digest("hex");
}

export function createAuditSignature(auditHash: string): string {
  return crypto.createHmac("sha256", signingKey()).update(auditHash).digest("hex");
}

export function randomBytes(n: number): Buffer {
  return crypto.randomBytes(n);
}

export function randomUUID(): string {
  return crypto.randomUUID();
}

export function merkleRoot(values: string[]): string | null {
  if (!values.length) return null;
  let layer = values.map((value) => crypto.createHash("sha256").update(value).digest("hex"));
  while (layer.length > 1) {
    const next: string[] = [];
    for (let index = 0; index < layer.length; index += 2) {
      const left = layer[index];
      const right = layer[index + 1] ?? left;
      next.push(crypto.createHash("sha256").update(`${left}:${right}`).digest("hex"));
    }
    layer = next;
  }
  return layer[0] ?? null;
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function timingSafeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
