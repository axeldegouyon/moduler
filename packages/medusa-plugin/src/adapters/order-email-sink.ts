import type {
  EmailTemplate,
  DeliveryResult,
  EventSink,
  OutboundEvent,
  StoreConfig,
} from "@modulerjs/config";
import { moneyText } from "../lib/money";
import type { Emails } from "../services/notifications/emails";
import type { OrderEmailDetails } from "../services/notifications/order-email-details";
import type { SignedLinks } from "../services/orders/order-links";
import type { OrderReader } from "../services/store/order-reader";

const STAGE_TEMPLATES: Record<string, EmailTemplate> = {
  PREPARING: "order_preparing",
  SHIPPED: "order_shipped",
  DELIVERED: "order_delivered",
  CANCELLED: "order_cancelled",
};

/** Emails the customer when an order moves on; the outbox gives it retries and alerts. */
export class OrderEmailSink implements EventSink {
  readonly purpose = null;
  readonly events = [
    "order.placed",
    "order.stage_changed",
    "order.refunded",
    "order.withdrawn",
  ] as const;

  /**
   * @param emails Sends the emails.
   * @param orders Reads the orders.
   * @param links Signs the links.
   * @param config The store config.
   * @param details Reads what an email shows beyond the order, and records what was sent.
   */
  constructor(
    private readonly emails: Pick<Emails, "send">,
    private readonly orders: Pick<OrderReader, "read">,
    private readonly links: SignedLinks,
    private readonly config: Pick<StoreConfig, "identity" | "defaultLocale">,
    private readonly details: Pick<OrderEmailDetails, "read" | "onSent">,
  ) {}

  /** @inheritdoc */
  async send(event: OutboundEvent): Promise<DeliveryResult> {
    const template = templateFor(event);
    if (!template) return { status: "SENT" };
    const order = await this.orders.read(event.properties.order_id as string);
    if (!order?.email) return { status: "SKIPPED_NO_EMAIL" };
    const locale = order.locale ?? this.config.defaultLocale;
    const refunded = event.name === "order.refunded" && Number(event.properties.value);
    try {
      await this.emails.send({
        template,
        to: order.email,
        locale,
        idempotencyKey: `${event.eventId}:${template}`,
        data: {
          store_name: this.config.identity.name,
          order_number: order.number,
          first_name: order.recipient.firstName,
          items: order.lines.map(({ title, quantity, unitPrice }) => ({
            title,
            quantity,
            unit_price: unitPrice,
          })),
          total: order.total,
          total_text: moneyText(order.total, order.currencyCode, locale),
          currency: order.currencyCode,
          status_url: this.links.link(locale, "order-status", "order-status", order.id),
          withdrawal_url: this.links.link(locale, "withdrawal", "withdrawal", order.id),
          ...(refunded && {
            refunded,
            refunded_text: moneyText(refunded, order.currencyCode, locale),
          }),
          ...(await this.details.read(event, order.id)),
        },
      });
      await this.details.onSent(event);
      return { status: "SENT" };
    } catch {
      return { status: "RETRY" };
    }
  }
}

/**
 * Choose the email of an event.
 *
 * @param event The event.
 * @returns The template, or null when the event has no email.
 */
function templateFor(event: OutboundEvent): EmailTemplate | null {
  switch (event.name) {
    case "order.placed":
      return "order_placed";
    case "order.stage_changed":
      return STAGE_TEMPLATES[event.properties.stage as string] ?? null;
    case "order.refunded":
      return "order_refunded";
    case "order.withdrawn":
      return "withdrawal_acknowledged";
    default:
      return null;
  }
}
