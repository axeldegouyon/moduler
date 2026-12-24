import type { StoreConfig } from "@moduler/config";
import { signToken, type TokenPurpose, verifyToken } from "../../lib/crypto";

const DAY_MS = 86_400_000;
const STATUS_LINK_DAYS = 90;

/** Builds and checks the signed links sent by email. */
export class SignedLinks {
  /** @param identity The store's identity. @param secret The signing secret. */
  constructor(
    private readonly identity: Pick<StoreConfig["identity"], "domain">,
    private readonly secret: string,
  ) {}

  /** @returns The storefront's address, without a trailing slash. */
  get storeUrl(): string {
    const { domain } = this.identity;
    return `${domain.startsWith("localhost") ? "http" : "https"}://${domain}`;
  }

  /**
   * Build a link to a storefront page.
   *
   * @param locale The locale of the page.
   * @param path The page, without its locale.
   * @param purpose What the token allows.
   * @param subject What the token is about.
   * @param days How long the link works.
   * @returns The address.
   */
  link(
    locale: string,
    path: string,
    purpose: TokenPurpose,
    subject: string,
    days: number = STATUS_LINK_DAYS,
  ): string {
    const token = this.sign(purpose, subject, days);
    // The fragment never reaches a server log or a referrer header.
    return `${this.storeUrl}/${locale}/${path}#token=${token}`;
  }

  /**
   * Sign a token.
   *
   * @param purpose What it allows.
   * @param subject What it is about.
   * @param days How long it works.
   * @returns The token.
   */
  sign(purpose: TokenPurpose, subject: string, days: number): string {
    return signToken(purpose, subject, new Date(Date.now() + days * DAY_MS), this.secret);
  }

  /**
   * Check a token.
   *
   * @param purpose What it must allow.
   * @param token The token.
   * @returns What it is about, or null when it is invalid or expired.
   */
  verify(purpose: TokenPurpose, token: string): string | null {
    try {
      return verifyToken(purpose, token, this.secret);
    } catch {
      return null;
    }
  }
}
