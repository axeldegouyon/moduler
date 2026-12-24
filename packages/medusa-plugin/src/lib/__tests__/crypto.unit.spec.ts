import {
  decrypt,
  encrypt,
  hashEmail,
  hashToken,
  randomToken,
  safeEqual,
  signToken,
  verifyToken,
} from "../crypto";

const secret = "a-signing-secret-for-tests";
const later = new Date(Date.now() + 60_000);

describe("signed tokens", () => {
  it("returns the subject of a valid token", () => {
    expect(
      verifyToken("order-status", signToken("order-status", "o1", later, secret), secret),
    ).toBe("o1");
  });

  it("refuses an expired token, another purpose and another secret", () => {
    const token = signToken("order-status", "o1", later, secret);
    expect(verifyToken("order-status", token, secret, new Date(later.getTime() + 1000))).toBeNull();
    expect(verifyToken("withdrawal", token, secret)).toBeNull();
    expect(verifyToken("order-status", token, "another-secret")).toBeNull();
  });

  it("refuses an altered subject", () => {
    const [, signature] = signToken("order-status", "o1", later, secret).split(".");
    const forged = Buffer.from(JSON.stringify(["o2", 9_999_999_999])).toString("base64url");
    expect(verifyToken("order-status", `${forged}.${signature}`, secret)).toBeNull();
  });

  it.each(["", ".", "a", "a.b.c", "%%%.%%%"])("refuses the malformed token %p", (token) => {
    expect(verifyToken("order-status", token, secret)).toBeNull();
  });
});

describe("encryption", () => {
  it("restores the value and never repeats a ciphertext", () => {
    const first = encrypt("whsec", secret);
    expect(first).not.toBe(encrypt("whsec", secret));
    expect(decrypt(first, secret)).toBe("whsec");
  });

  it("refuses an altered value or another key", () => {
    const data = Buffer.from(encrypt("whsec", secret), "base64url");
    data[data.length - 1] ^= 1;
    expect(() => decrypt(data.toString("base64url"), secret)).toThrow();
    expect(() => decrypt(encrypt("whsec", secret), "another-key")).toThrow();
  });
});

describe("hashes", () => {
  it("treats an email the same whatever its case, and depends on the secret", () => {
    expect(hashEmail(" A@Example.com", secret)).toBe(hashEmail("a@example.com", secret));
    expect(hashEmail("a@example.com", secret)).not.toBe(hashEmail("a@example.com", "other"));
  });

  it("creates distinct tokens and compares safely", () => {
    expect(randomToken()).not.toBe(randomToken());
    expect(hashToken("a")).toHaveLength(64);
    expect(safeEqual("a", "a")).toBe(true);
    expect(safeEqual("a", "ab")).toBe(false);
  });
});
