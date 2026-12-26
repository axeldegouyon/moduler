import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Derive a 256-bit key for one use, so that a key is never shared between features.
 *
 * @param secret The configured secret.
 * @param purpose What the key is for.
 * @returns The derived key.
 */
export function deriveKey(secret: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "moduler", purpose, 32));
}

/**
 * Compare two strings in constant time.
 *
 * @param a The first string.
 * @param b The second string.
 * @returns True when they are equal.
 */
export function safeEqual(a: string, b: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/**
 * Create a random token for a link or a webhook secret.
 *
 * @returns 256 random bits, URL-safe.
 */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Hash a high-entropy token before storing it.
 *
 * @param token The token.
 * @returns Its SHA-256 digest, in hexadecimal.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Hash an email with a secret key: a plain hash of an email can be guessed.
 *
 * @param email The email.
 * @param secret The store's signing secret.
 * @returns The keyed digest, in hexadecimal.
 */
export function hashEmail(email: string, secret: string): string {
  return createHmac("sha256", deriveKey(secret, "email-hash"))
    .update(email.trim().toLowerCase())
    .digest("hex");
}

/**
 * Encrypt a secret with AES-256-GCM.
 *
 * @param plaintext The secret.
 * @param key The store's encryption key.
 * @returns The initialization vector, tag and ciphertext, in base64url.
 */
export function encrypt(plaintext: string, key: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(key, "encryption"), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

/**
 * Decrypt a value made by {@link encrypt}.
 *
 * @param encrypted The encrypted value.
 * @param key The store's encryption key.
 * @returns The secret.
 * @throws {Error} If the key is wrong or the value was altered.
 */
export function decrypt(encrypted: string, key: string): string {
  const data = Buffer.from(encrypted, "base64url");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    deriveKey(key, "encryption"),
    data.subarray(0, IV_BYTES),
    { authTagLength: TAG_BYTES },
  );
  decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([
    decipher.update(data.subarray(IV_BYTES + TAG_BYTES)),
    decipher.final(),
  ]).toString("utf8");
}

/** What a signed link gives access to; a token of one kind is refused for another. */
export type TokenPurpose =
  | "order-status"
  | "withdrawal"
  | "cart-resume"
  | "privacy-request"
  | "affiliate-sign-in"
  | "customer-sign-in"
  | "subscription";

/**
 * Create a signed, expiring token for a link.
 *
 * @param purpose What the link does.
 * @param subject The id the link gives access to.
 * @param expiresAt When the link stops working.
 * @param secret The store's signing secret.
 * @returns The token, URL-safe.
 */
export function signToken(
  purpose: TokenPurpose,
  subject: string,
  expiresAt: Date,
  secret: string,
): string {
  const payload = Buffer.from(
    JSON.stringify([subject, Math.floor(expiresAt.getTime() / 1000)]),
  ).toString("base64url");
  return `${payload}.${tokenSignature(purpose, payload, secret)}`;
}

/**
 * Read a token made by {@link signToken}.
 *
 * @param purpose The expected use.
 * @param token The token received.
 * @param secret The store's signing secret.
 * @param now The current time.
 * @returns The subject, or null when the token is altered, expired or made for another use.
 */
export function verifyToken(
  purpose: TokenPurpose,
  token: string,
  secret: string,
  now: Date = new Date(),
): string | null {
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  if (!safeEqual(signature, tokenSignature(purpose, payload, secret))) return null;
  const [subject, expiresAt] = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as [
    string,
    number,
  ];
  return expiresAt * 1000 > now.getTime() ? subject : null;
}

/**
 * Sign a token payload.
 *
 * @param purpose The token's use, part of the key.
 * @param payload The encoded payload.
 * @param secret The store's signing secret.
 * @returns The signature, URL-safe.
 */
function tokenSignature(purpose: TokenPurpose, payload: string, secret: string): string {
  return createHmac("sha256", deriveKey(secret, `token:${purpose}`))
    .update(payload)
    .digest("base64url");
}
