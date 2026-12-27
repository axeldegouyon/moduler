import {
  type ContextOf,
  defineServer,
  type MarketingGateway,
  type OutboundEvent,
  type SetupReport,
} from "@modulerjs/config";
import { SandboxLog } from "@modulerjs/config/sandbox";
import marketingSandbox from "./index.ts";

/** Remembers the profiles until the next start, and writes each request in `marketing.jsonl`. */
export class SandboxMarketing implements MarketingGateway {
  /** The people it knows, with their choice when they made one. */
  readonly profiles = new Map<string, { locale?: string; subscribed?: boolean }>();
  readonly events: { email: string; event: OutboundEvent }[] = [];
  /** Refuses every request, to see what the store does then. */
  isDown = false;
  readonly #log: SandboxLog;

  /** @param context Where the files go. */
  constructor({ settings }: Pick<ContextOf<typeof marketingSandbox>, "settings">) {
    this.#log = new SandboxLog(settings.folder, "marketing");
  }

  /** @inheritdoc */
  async identify(profile: { email: string; locale: string; optIn?: boolean }): Promise<void> {
    const { email, locale, optIn } = profile;
    await this.#receive("identify", profile);
    const known = this.profiles.get(email);
    this.profiles.set(email, {
      ...known,
      locale,
      ...(optIn !== undefined && { subscribed: optIn }),
    });
  }

  /** @inheritdoc */
  async setSubscription(email: string, subscribed: boolean): Promise<void> {
    await this.#receive("setSubscription", { email, subscribed });
    this.profiles.set(email, { ...this.profiles.get(email), subscribed });
  }

  /** @inheritdoc */
  async track(email: string, event: OutboundEvent): Promise<void> {
    await this.#receive("track", { email, event });
    if (this.events.some((known) => known.event.eventId === event.eventId)) return;
    this.events.push({ email, event });
  }

  /** @inheritdoc */
  async listUnengaged(): Promise<string[]> {
    await this.#receive("listUnengaged");
    // It sends no campaign, so nobody has left one unopened.
    return [];
  }

  /** @inheritdoc */
  async listOptOuts(emails: string[]): Promise<string[]> {
    await this.#receive("listOptOuts");
    return emails.filter((email) => this.profiles.get(email)?.subscribed === false);
  }

  /** @inheritdoc */
  async erase(email: string): Promise<void> {
    await this.#receive("erase", { email });
    this.profiles.delete(email);
    this.events.splice(0, Infinity, ...this.events.filter((known) => known.email !== email));
  }

  /** @inheritdoc */
  async setup(): Promise<SetupReport> {
    await this.#receive("setup");
    return { created: [], toStart: [] };
  }

  async #receive(request: string, details: object = {}): Promise<void> {
    if (this.isDown) throw new Error("The marketing sandbox is down");
    await this.#log.write({ request, ...details });
  }
}

export default defineServer(marketingSandbox, (context) => new SandboxMarketing(context));
