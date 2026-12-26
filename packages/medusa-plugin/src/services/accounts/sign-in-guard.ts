import { createHmac } from "node:crypto";
import { isIPv6 } from "node:net";
import { deriveKey } from "../../lib/crypto";
import type AccountsModuleService from "../../modules/accounts/service";

/** Failures that cost nothing: people mistype. */
const FREE_FAILURES = 5;
const FIRST_WAIT_SECONDS = 5;
const MAX_WAIT_SECONDS = 15 * 60;
/** Longest an answer is held back when the failures come from many addresses. */
const MAX_HOLD_SECONDS = 10;
/** How long without a failure before the earlier ones are forgotten. */
const FORGET_SECONDS = 60 * 60;
/** Links sent to one email before the next ones wait. */
const FREE_EMAILS = 3;
const FIRST_EMAIL_WAIT_SECONDS = 60;

/** What is protected; each one counts its own failures. */
export type GuardedArea = "sign-in" | "lookup";

export interface Attempt {
  area: GuardedArea;
  ip: string;
  /** The email that was typed, if any. */
  email?: string;
}

/** What an attempt must do before it is tried. */
export interface Verdict {
  /** Seconds until the address may try again; 0 when it may now. */
  refusedForSeconds: number;
  /** Seconds to hold the attempt back; it is then tried like any other. */
  holdSeconds: number;
}

/**
 * Double a wait after each failure.
 *
 * @param failures The failures so far.
 * @param free Those that cost nothing.
 * @param first The first wait, in seconds.
 * @param max The longest wait.
 * @returns The wait, in seconds.
 */
export function growingWait(failures: number, free: number, first: number, max: number): number {
  return failures < free ? 0 : Math.min(first * 2 ** Math.min(failures - free, 30), max);
}

/**
 * Get what identifies a network address. One IPv6 customer owns a whole /64 network, and could
 * change address at each attempt.
 *
 * @param ip The address.
 * @returns The address, or the network of an IPv6 one.
 */
export function networkOf(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  if (!isIPv6(ip)) return ip;
  const [head = "", tail] = ip.toLowerCase().split("%")[0]!.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : 8 - start.length - end.length;
  const groups = [...start, ...Array.from({ length: zeros }, () => "0"), ...end];
  return groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}

/**
 * Slows down people who guess passwords or order numbers. An address that fails waits longer and
 * longer. An email that fails from everywhere is only answered more slowly, by a few seconds:
 * nobody can lock an account by failing on purpose.
 */
export class SignInGuard {
  /** @param store Counts the attempts. @param secret The store's signing secret. */
  constructor(
    private readonly store: Pick<AccountsModuleService, "countAttempt" | "uncountAttempt">,
    private readonly secret: string,
  ) {}

  /**
   * Count an attempt, and tell what it must wait for.
   *
   * @param attempt Who tries what.
   * @param now The current time.
   * @returns The verdict.
   */
  async enter({ area, ip, email }: Attempt, now: Date = new Date()): Promise<Verdict> {
    const { waitSeconds } = await this.store.countAttempt(
      this.key(area, "ip", networkOf(ip)),
      {
        waitAfter: (failures) =>
          growingWait(failures, FREE_FAILURES, FIRST_WAIT_SECONDS, MAX_WAIT_SECONDS),
        forgetSeconds: FORGET_SECONDS,
      },
      now,
    );
    if (waitSeconds > 0) return { refusedForSeconds: waitSeconds, holdSeconds: 0 };
    if (!email) return { refusedForSeconds: 0, holdSeconds: 0 };
    const { failures } = await this.store.countAttempt(
      this.key(area, "email", email),
      { waitAfter: () => 0, forgetSeconds: FORGET_SECONDS },
      now,
    );
    return {
      refusedForSeconds: 0,
      holdSeconds: growingWait(failures, FREE_FAILURES, 1, MAX_HOLD_SECONDS),
    };
  }

  /**
   * Take back an attempt that worked, or that could not be tried.
   *
   * @param attempt The attempt given to {@link enter}.
   */
  async release({ area, ip, email }: Attempt): Promise<void> {
    // One failure less, not none: an attacker with an account of their own would start afresh.
    await this.store.uncountAttempt(this.key(area, "ip", networkOf(ip)));
    if (email) await this.store.uncountAttempt(this.key(area, "email", email));
  }

  /**
   * Tell whether a link may be sent to an email now. The earlier links still work, so somebody who
   * asks for too many of them keeps nobody out.
   *
   * @param email The email.
   * @param now The current time.
   * @returns False when too many were sent.
   */
  async mayEmail(email: string, now: Date = new Date()): Promise<boolean> {
    const { waitSeconds } = await this.store.countAttempt(
      this.key("link", "email", email),
      {
        waitAfter: (sent) =>
          growingWait(sent, FREE_EMAILS, FIRST_EMAIL_WAIT_SECONDS, MAX_WAIT_SECONDS),
        forgetSeconds: FORGET_SECONDS,
      },
      now,
    );
    return waitSeconds === 0;
  }

  /** @param area What is tried. @param kind What is counted. @param value It. @returns The key. */
  private key(area: string, kind: "ip" | "email", value: string): string {
    const hash = createHmac("sha256", deriveKey(this.secret, "sign-in-throttle"))
      .update(value.trim().toLowerCase())
      .digest("hex");
    return `${area}:${kind}:${hash}`;
  }
}
