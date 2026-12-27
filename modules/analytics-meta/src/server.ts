import { createHash } from "node:crypto";
import {
  type ContextOf,
  defineServer,
  type DeliveryResult,
  type EventName,
  type EventSink,
  type OutboundEvent,
  storeUrl,
} from "@modulerjs/config";
import { contentsOf } from "./contents.ts";
import meta, { META_EVENTS } from "./index.ts";

const TIMEOUT_MS = 10_000;

const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");

/** Sends events to Meta's Conversions API; always used behind the consent guard. */
export class MetaSink implements EventSink {
  readonly purpose = "MARKETING";
  readonly events = Object.keys(META_EVENTS) as EventName[];

  private readonly context: ContextOf<typeof meta>;
  private readonly http: typeof fetch;

  /**
   * @param context The store, the account, and who an event is about.
   * @param http The HTTP client.
   */
  constructor(
    context: ContextOf<typeof meta>,
    http: typeof fetch = (input, init) => fetch(input, init),
  ) {
    this.context = context;
    this.http = http;
  }

  /** @inheritdoc */
  async send(event: OutboundEvent): Promise<DeliveryResult> {
    const { config, settings, secrets, contacts } = this.context;
    if (!isMetaEvent(event.name)) return { status: "SENT" };
    const { pixelId, apiVersion, testEventCode } = settings;
    const contact = await contacts.resolve(event);
    // Meta wants digits only, without the zeros before the country code.
    const phone = contact?.phone?.replace(/\D/g, "").replace(/^0+/, "");
    const { value, currency, product_id, items } = event.properties as {
      value?: number;
      currency?: string;
      product_id?: string;
      items?: { product_id: string; quantity: number }[];
    };
    const body = {
      access_token: secrets.accessToken,
      ...(testEventCode && { test_event_code: testEventCode }),
      data: [
        {
          event_name: META_EVENTS[event.name],
          event_id: event.eventId,
          event_time: Math.floor(event.occurredAt.getTime() / 1000),
          // Meta refuses a website event without its browser.
          action_source: event.userAgent ? "website" : "other",
          event_source_url: storeUrl(config),
          user_data: {
            // A random id, written as the Pixel writes it, so that Meta can match both.
            external_id: [event.subjectId],
            ...(contact && { em: [sha256(contact.email.trim().toLowerCase())] }),
            ...(phone && { ph: [sha256(phone)] }),
            ...(event.userAgent && { client_user_agent: event.userAgent }),
          },
          custom_data: {
            value,
            currency: currency?.toUpperCase(),
            ...contentsOf(
              event.name,
              items?.map((item) => ({ id: item.product_id, quantity: item.quantity })) ??
                (product_id ? [{ id: product_id, quantity: 1 }] : []),
            ),
          },
        },
      ],
    };
    try {
      const response = await this.http(
        `https://graph.facebook.com/${apiVersion}/${pixelId}/events`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      return { status: response.ok ? "SENT" : "RETRY", responseCode: response.status };
    } catch {
      return { status: "RETRY" };
    }
  }
}

/** @param name An event. @returns Whether Meta receives it. */
function isMetaEvent(name: EventName): name is EventName & keyof typeof META_EVENTS {
  return Object.hasOwn(META_EVENTS, name);
}

export default defineServer(meta, (context) => new MetaSink(context));
