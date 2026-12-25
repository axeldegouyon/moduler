import type { ConsentChoice, TrackingPurpose } from "@modulerjs/config/browser";
import { CONSENT_COOKIE, parseChoice } from "./choice.js";
import { REFERRAL_COOKIE } from "../affiliates/referral.js";
import { storeApi } from "../client/api.js";
import { parseCookies } from "../data/cookies.js";

type Listener = () => void;

/** Holds the visitor's privacy choice; no tracker that needs one starts before it. */
class ConsentManager {
  readonly #listeners = new Set<Listener>();
  #choice: ConsentChoice | null | undefined;
  #isAsking = false;

  /** @returns The current choice, or null while there is none. */
  readonly get = (): ConsentChoice | null => {
    if (typeof document === "undefined") return null;
    this.#choice ??= parseChoice(parseCookies(document.cookie).get(CONSENT_COOKIE));
    return this.#choice;
  };

  /** @returns Whether the visitor asked to change their choice. */
  readonly isAsking = (): boolean => this.#isAsking;

  /** @param listener Called after each change. @returns A function that stops it. */
  readonly subscribe = (listener: Listener): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Show the banner again, for a visitor who wants to change their choice. */
  ask(): void {
    this.#isAsking = true;
    this.#notify();
  }

  /**
   * Store a choice, here and as a proof in the backend.
   *
   * @param accepted What the visitor accepts.
   * @param policyVersion The version of the policy they could read.
   * @param validDays Days before they are asked again.
   */
  save(accepted: readonly TrackingPurpose[], policyVersion: string, validDays: number): void {
    const previous = this.get();
    const purposes = {
      analytics: accepted.includes("analytics"),
      marketing: accepted.includes("marketing"),
    };
    const choice: ConsentChoice = {
      subjectId: previous?.subjectId ?? crypto.randomUUID(),
      ...purposes,
      policyVersion,
      at: Date.now(),
    };
    writeCookie(CONSENT_COOKIE, JSON.stringify(choice), validDays);
    if (!purposes.marketing) writeCookie(REFERRAL_COOKIE, "", 0);
    this.#choice = choice;
    this.#isAsking = false;
    this.#notify();
    void storeApi("consent", {
      method: "POST",
      keepalive: true,
      body: {
        subject_id: choice.subjectId,
        policy_version: policyVersion,
        purposes: { ANALYTICS: purposes.analytics, MARKETING: purposes.marketing },
      },
    }).catch(() => undefined);
    // A script that already runs cannot be unloaded, so the page starts again without it.
    const isWithdrawn =
      (previous?.analytics && !purposes.analytics) || (previous?.marketing && !purposes.marketing);
    if (isWithdrawn) window.location.reload();
  }

  /** Tell the page that something changed. */
  #notify(): void {
    for (const listener of this.#listeners) listener();
  }
}

export const consent = new ConsentManager();

/**
 * Write a cookie that scripts and the server can read.
 *
 * @param name Its name.
 * @param value Its value.
 * @param days How long it lasts; zero deletes it.
 */
export function writeCookie(name: string, value: string, days: number): void {
  const isSecure = window.location.protocol === "https:";
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${days * 86_400}; SameSite=Lax${isSecure ? "; Secure" : ""}`;
}
