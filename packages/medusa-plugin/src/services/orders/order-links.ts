import { type StoreConfig, storeUrl } from "@modulerjs/config";
import { signToken, type TokenPurpose, verifyToken } from "../../lib/crypto";

const DAY_MS = 86_400_000;

/** Builds and checks the signed links sent by email. */
export class SignedLinks {
  /** @param config The store config. @param secret The signing secret. */
  constructor(
    private readonly config: Pick<StoreConfig, "identity" | "links">,
    private readonly secret: string,
  ) {}

  /** @returns The storefront's address, without a trailing slash. */
  get storeUrl(): string {
    return storeUrl(this.config);
  }

  /**
   * Build a link to a storefront page.
   *
   * @param locale The locale of the page.
   * @param path The page, without its locale.
   * @param purpose What the token allows.
   * @param subject What the token is about.
   * @param days How long the link works; as long as the links about an order by default.
   * @returns The address.
   */
  link(
    locale: string,
    path: string,
    purpose: TokenPurpose,
    subject: string,
    days: number = this.config.links.orderStatusDays,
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
