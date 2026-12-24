import { createHash } from "node:crypto";
import type {
  ContactResolver,
  DeliveryResult,
  EventName,
  EventSink,
  OutboundEvent,
} from "@moduler/config";

const TIMEOUT_MS = 10_000;

/** Meta's name for each event it receives; no other event is ever sent. */
const META_EVENTS: Partial<Record<EventName, string>> = {
  "product.viewed": "ViewContent",
  "cart.updated": "AddToCart",
  "checkout.started": "InitiateCheckout",
  "order.placed": "Purchase",
};

const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");

/** Sends events to Meta's Conversions API; always used behind the consent guard. */
export class MetaCapiSink implements EventSink {
  readonly purpose = "MARKETING";
  readonly events = Object.keys(META_EVENTS) as EventName[];

  /**
   * @param options The pixel, its token and the store's address.
   * @param contacts Finds the email and phone of an event.
   * @param http The HTTP client.
   */
  constructor(
    private readonly options: {
      pixelId: string;
      accessToken: string;
      apiVersion: string;
      storeUrl: string;
    },
    private readonly contacts: ContactResolver,
    private readonly http: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  /** @inheritdoc */
  async send(event: OutboundEvent): Promise<DeliveryResult> {
    const name = META_EVENTS[event.name];
    if (!name) return { status: "SENT" };
    const contact = await this.contacts.resolve(event);
    const phone = contact?.phone?.replace(/\D/g, "");
    const { value, currency, product_id, items } = event.properties as {
      value?: number;
      currency?: string;
      product_id?: string;
      items?: { product_id: string }[];
    };
    const body = {
      access_token: this.options.accessToken,
      data: [
        {
          event_name: name,
          event_id: event.eventId,
          event_time: Math.floor(event.occurredAt.getTime() / 1000),
          // Meta refuses a website event without its browser.
          action_source: event.userAgent ? "website" : "other",
          event_source_url: this.options.storeUrl,
          user_data: {
            external_id: [sha256(event.subjectId)],
            ...(contact && { em: [sha256(contact.email.trim().toLowerCase())] }),
            ...(phone && { ph: [sha256(phone)] }),
            ...(event.userAgent && { client_user_agent: event.userAgent }),
          },
          custom_data: {
            value,
            currency: currency?.toUpperCase(),
            content_type: "product",
            content_ids: items ? items.map((item) => item.product_id) : [product_id],
          },
        },
      ],
    };
    try {
      const response = await this.http(
        `https://graph.facebook.com/${this.options.apiVersion}/${this.options.pixelId}/events`,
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
