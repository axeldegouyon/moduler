import type { ConsentPurpose, EventName } from "./events.js";
import type { StoreConfig } from "./store-config.js";

type Env = Readonly<Record<string, string | undefined>>;

/** What an adapter is built from: the store config, and the environment that holds its secrets. */
export interface AdapterContext {
  config: StoreConfig;
  env: Env;
}

/** Builds an adapter. It runs once, when the application first needs the adapter. */
export type AdapterFactory<T> = (context: AdapterContext) => T;

/** The person an event is about, when the store knows their email. */
export interface Contact {
  email: string;
  phone?: string | null;
  firstName?: string | null;
  locale?: string | null;
}

/** A commerce event, as it leaves the store. */
export interface OutboundEvent {
  eventId: string;
  name: EventName;
  schemaVersion: number;
  occurredAt: Date;
  subjectId: string;
  customerId: string | null;
  properties: Record<string, unknown>;
  /** For the sinks that need it by contract; never part of what other tools receive. */
  userAgent?: string | null;
}

/** What a sink did with an event. A `RETRY` is tried again for a day. */
export type DeliveryResult =
  | { status: "SENT"; responseCode?: number }
  | { status: "SKIPPED_NO_CONSENT" | "SKIPPED_NO_EMAIL" }
  | { status: "RETRY"; responseCode?: number };

/** Finds who an event is about. */
export interface ContactResolver {
  resolve(event: OutboundEvent): Promise<Contact | null>;
}

/**
 * Port to a tool that receives the store's events on the server, for example an analytics
 * service. The outbox calls it, with retries, and only with the consent it asks for.
 */
export interface EventSink {
  /** The consent the sink needs, or null when it needs none. */
  readonly purpose: ConsentPurpose | null;
  /** The events it receives; every event when it is left out. */
  readonly events?: readonly EventName[];
  /** @param event The event. @returns What was done; a temporary failure is a RETRY. */
  send(event: OutboundEvent): Promise<DeliveryResult>;
}

/** Builds a sink, which may ask who an event is about. */
export type EventSinkFactory = (
  context: AdapterContext & { contacts: ContactResolver },
) => EventSink;

/** What preparing a tool changed there. */
export interface SetupReport {
  /** What was missing; what the operator changed in the tool is never replaced. */
  created: string[];
  /** What an operator has to review and start in the tool. */
  toStart: string[];
}

/** An adapter that can prepare its tool, for example create its templates. */
export interface Preparable {
  /** Create what is missing in the tool. It can run again after every upgrade. */
  setup?(): Promise<SetupReport>;
}

/** Port to the store's marketing tool, which sends the campaigns. */
export interface MarketingGateway extends Preparable {
  /** Create or update a profile. `optIn` is given only when the person has just chosen. */
  identify(profile: { email: string; locale: string; optIn?: boolean }): Promise<void>;
  setSubscription(email: string, subscribed: boolean): Promise<void>;
  /** Record an event on a profile, which can start a journey; its id lets the tool drop a repeat. */
  track(email: string, event: OutboundEvent): Promise<void>;
  /** @returns Among the given emails, those who received campaigns since a date and opened none. */
  listUnengaged(emails: string[], since: Date): Promise<string[]>;
  /** @returns Among the given emails, those that opted out in the tool. */
  listOptOuts(emails: string[]): Promise<string[]>;
  /** Delete everything the tool knows about a person. */
  erase(email: string): Promise<void>;
}

/** Every transactional email of Moduler. */
export const EMAIL_TEMPLATES = [
  "order_placed",
  "order_preparing",
  "order_shipped",
  "order_delivered",
  "order_cancelled",
  "order_refunded",
  "withdrawal_acknowledged",
  "privacy_confirm",
  "customer_sign_in",
  "affiliate_sign_in",
  "affiliate_payout_method_missing",
  "affiliate_payout_method_changed",
  "subscription_renewal_notice",
  "subscription_payment_failed",
  "subscription_paused",
  "subscription_postponed",
  "subscription_cancelled",
  "contact_message",
  "operator_alert",
  "operator_password_reset",
] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

export interface TransactionalMessage {
  /** The same for a repeated message, so that the tool can drop it. */
  messageId: string;
  template: EmailTemplate;
  to: string;
  locale: string;
  /** What the email shows; the emails guide lists the properties of each template. */
  data: Record<string, unknown>;
}

/** Port to the service that sends the emails customers wait for. */
export interface TransactionalMailer extends Preparable {
  /** @param message The email. @throws If it was not accepted; the caller may try again. */
  send(message: TransactionalMessage): Promise<void>;
}

/** The adapters a store installs, by the key its config names them with. */
export interface IntegrationAdapters {
  /** Chosen by `email.adapterKey`. */
  mailers?: Readonly<Record<string, AdapterFactory<TransactionalMailer>>>;
  /** Chosen by `marketing.adapterKey`. */
  marketing?: Readonly<Record<string, AdapterFactory<MarketingGateway>>>;
  /** Turned on by `analytics.sinks`. */
  sinks?: Readonly<Record<string, EventSinkFactory>>;
}
