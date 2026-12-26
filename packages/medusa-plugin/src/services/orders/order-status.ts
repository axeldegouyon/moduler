import type { EmailAttachment, FulfilmentStage, StoreConfig } from "@modulerjs/config";
import { isWithdrawalOpen } from "../../modules/orders/domain/withdrawal-period";
import type SupplyModuleService from "../../modules/supply/service";
import type { Invoices } from "../invoices/invoices";
import type { OrderReader, StoreOrder } from "../store/order-reader";
import type { SignedLinks } from "./order-links";

const TIMELINE = ["RECEIVED", "PREPARING", "SHIPPED", "DELIVERED"] as const;

/** What a customer sees of an order: a first name and a city, never the address. */
export interface OrderStatusView {
  order_number: number;
  placed_at: string;
  first_name: string;
  city: string;
  stage: FulfilmentStage | null;
  steps: { stage: (typeof TIMELINE)[number]; reached_at: string | null }[];
  estimated_from: string | null;
  estimated_to: string | null;
  planned_delivery_at: string | null;
  trackings: { carrier: string; number: string; url: string | null }[];
  items: { id: string; title: string; quantity: number; product_id: string }[];
  withdrawal: { open: boolean; token: string };
  /**
   * The invoice and the credit notes. They show an address, so they are only listed for someone
   * who came from the link of an email.
   */
  documents?: { number: string; type: "INVOICE" | "CREDIT_NOTE"; issued_on: string }[];
}

/** How long the withdrawal token given with a status page works. */
const WITHDRAWAL_TOKEN_DAYS = 1;

/** Shows customers where their order is. */
export class OrderStatusService {
  /**
   * @param supply The supplier orders.
   * @param orders Reads the orders.
   * @param links Checks the signed links.
   * @param returns The store's return window.
   * @param invoices The documents of the orders.
   */
  constructor(
    private readonly supply: SupplyModuleService,
    private readonly orders: OrderReader,
    private readonly links: SignedLinks,
    private readonly returns: StoreConfig["returns"],
    private readonly invoices: Pick<Invoices, "ofOrder" | "file">,
  ) {}

  /**
   * Find an order from the link of an email.
   *
   * @param token The signed token.
   * @returns The view, or null when the token is invalid or expired.
   */
  async findByToken(token: string): Promise<OrderStatusView | null> {
    const orderId = this.links.verify("order-status", token);
    const order = orderId && (await this.orders.read(orderId));
    if (!order) return null;
    const documents = await this.invoices.ofOrder(order.id);
    return {
      ...(await this.describe(order)),
      documents: documents.map(({ number, type, issued_on }) => ({ number, type, issued_on })),
    };
  }

  /**
   * Get an invoice or a credit note, from the link of an email.
   *
   * @param token The signed token of the order.
   * @param number The number of the document.
   * @returns The PDF; null when the token is invalid or the document is about another order.
   */
  async readDocument(token: string, number: string): Promise<EmailAttachment | null> {
    const orderId = this.links.verify("order-status", token);
    const documents = orderId ? await this.invoices.ofOrder(orderId) : [];
    const document = documents.find((candidate) => candidate.number === number);
    return document ? this.invoices.file(document) : null;
  }

  /**
   * Find an order from its number and email.
   *
   * @param orderNumber The order number.
   * @param email The email of the order.
   * @returns The view, or null when the pair does not match.
   */
  async findByNumber(orderNumber: number, email: string): Promise<OrderStatusView | null> {
    const order = await this.orders.findByNumber(orderNumber, email);
    return order ? this.describe(order) : null;
  }

  /**
   * Tell whether an order can still be withdrawn from.
   *
   * @param orderId The order.
   * @returns True while the period is open, unless the order was cancelled.
   */
  async isWithdrawalOpen(orderId: string): Promise<boolean> {
    const { deliveredAt, stage } = await this.progress(orderId);
    return (
      stage !== "CANCELLED" && isWithdrawalOpen(deliveredAt, this.returns.windowDays, new Date())
    );
  }

  /**
   * Read the progress of an order.
   *
   * @param orderId The order.
   * @returns The supplier order, the date of each stage and the delivery date.
   */
  async progress(orderId: string) {
    const [supplierOrder] = await this.supply.listSupplierOrders(
      { order_id: orderId },
      { relations: ["stage_events", "shipments"] },
    );
    const reached = new Map(
      (supplierOrder?.stage_events ?? []).map((event) => [event.stage, event.occurred_at]),
    );
    const delivered = reached.get("DELIVERED");
    return {
      supplierOrder,
      reached,
      stage: supplierOrder?.stage ?? null,
      deliveredAt: delivered ? new Date(delivered) : null,
    };
  }

  /**
   * Describe an order for its customer.
   *
   * @param order The order.
   * @returns The view.
   */
  private async describe(order: StoreOrder): Promise<OrderStatusView> {
    const { supplierOrder, reached, stage, deliveredAt } = await this.progress(order.id);
    const cancelled = stage === "CANCELLED" || order.status === "canceled";
    const iso = (value: Date | string | null | undefined) =>
      value ? new Date(value).toISOString() : null;
    return {
      order_number: order.number,
      placed_at: order.createdAt.toISOString(),
      first_name: order.recipient.firstName,
      city: order.recipient.city,
      stage: cancelled ? "CANCELLED" : stage,
      steps: TIMELINE.map((step) => ({ stage: step, reached_at: iso(reached.get(step)) })),
      estimated_from: supplierOrder?.estimated_delivery_from ?? null,
      estimated_to: supplierOrder?.estimated_delivery_to ?? null,
      planned_delivery_at: iso(supplierOrder?.planned_delivery_at),
      trackings: (supplierOrder?.shipments ?? []).map((shipment) => ({
        carrier: shipment.carrier,
        number: shipment.tracking_number,
        url: shipment.tracking_url,
      })),
      items: order.lines.map((line) => ({
        id: line.id,
        title: line.title,
        quantity: line.quantity,
        product_id: line.productId,
      })),
      withdrawal: {
        open: !cancelled && isWithdrawalOpen(deliveredAt, this.returns.windowDays, new Date()),
        token: this.links.sign("withdrawal", order.id, WITHDRAWAL_TOKEN_DAYS),
      },
    };
  }
}
