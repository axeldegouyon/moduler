import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { subjectOf, USER_AGENT_KEY } from "../../lib/subject";
import type { PaidOrder, PaidOrderReader } from "../supply/paid-order";

export interface OrderLine {
  id: string;
  productId: string;
  variantId: string;
  title: string;
  quantity: number;
  unitPrice: number;
  /** Paid for the line, after discounts and without VAT. */
  netTotal: number;
}

export interface OrderPayment {
  id: string;
  providerId: string;
  amount: number;
  captured: boolean;
  canceled: boolean;
  refunds: { id: string; amount: number; createdAt: Date }[];
}

/** An order with everything Moduler's services read from it. */
export interface StoreOrder extends PaidOrder {
  email: string;
  locale: string | null;
  status: string;
  createdAt: Date;
  /** What was ordered; a cancellation does not change it. */
  total: number;
  /** Items and shipping after discounts, excluding VAT. */
  netTotal: number;
  /** The browser of a buyer who accepted marketing. */
  userAgent: string | null;
  lines: OrderLine[];
  payments: OrderPayment[];
  metadata: Record<string, unknown>;
}

const FIELDS = [
  "id",
  "display_id",
  "email",
  "locale",
  "status",
  "created_at",
  "currency_code",
  "customer_id",
  "metadata",
  "total",
  "credit_line_total",
  "items.*",
  "items.subtotal",
  "items.discount_subtotal",
  "items.variant.id",
  "items.variant.sku",
  "items.variant.weight",
  "items.variant.inventory_items.required_quantity",
  "items.variant.inventory_items.inventory.sku",
  "shipping_address.*",
  "shipping_methods.data",
  "payment_collections.payments.id",
  "payment_collections.payments.provider_id",
  "payment_collections.payments.amount",
  "payment_collections.payments.captured_at",
  "payment_collections.payments.canceled_at",
  "payment_collections.payments.refunds.id",
  "payment_collections.payments.refunds.amount",
  "payment_collections.payments.refunds.created_at",
  "shipping_methods.subtotal",
  "shipping_methods.discount_subtotal",
];

interface RawItem {
  id: string;
  title: string;
  product_title?: string;
  product_id: string;
  variant_id: string;
  quantity: number;
  unit_price: number;
  subtotal?: number;
  discount_subtotal?: number;
  variant?: {
    id: string;
    sku?: string | null;
    weight?: number | null;
    inventory_items?: { required_quantity: number; inventory?: { sku?: string | null } }[];
  } | null;
}

/** Reads orders through Medusa's query engine. */
export class OrderReader implements PaidOrderReader {
  /** @param container Medusa's container. */
  constructor(private readonly container: MedusaContainer) {}

  /**
   * Read an order.
   *
   * @param orderId The order.
   * @returns The order, or null when it does not exist.
   */
  async read(orderId: string): Promise<StoreOrder | null> {
    const [order] = await this.list({ id: orderId });
    return order ?? null;
  }

  /**
   * Find an order from what the customer knows.
   *
   * @param orderNumber The number printed in the emails.
   * @param email The email of the order.
   * @returns The order, or null when the pair does not match.
   */
  async findByNumber(orderNumber: number, email: string): Promise<StoreOrder | null> {
    const [order] = await this.list({ display_id: orderNumber });
    return order && order.email.toLowerCase() === email.trim().toLowerCase() ? order : null;
  }

  /**
   * Find the order a payment belongs to.
   *
   * @param paymentId The payment.
   * @returns The order's id, or null while the cart is not completed.
   */
  async findIdByPayment(paymentId: string): Promise<string | null> {
    const { data } = await this.query().graph({
      entity: "payment",
      fields: ["payment_collection.order.id"],
      filters: { id: paymentId },
    });
    const [payment] = data as { payment_collection?: { order?: { id: string } } }[];
    return payment?.payment_collection?.order?.id ?? null;
  }

  /**
   * List the ids of orders, without reading what they hold.
   *
   * @param filters Medusa's order filters.
   * @returns The ids.
   */
  async listIds(filters: Record<string, unknown>): Promise<string[]> {
    const { data } = await this.query().graph({ entity: "order", fields: ["id"], filters });
    return data.map(({ id }) => id);
  }

  /**
   * List orders.
   *
   * @param filters Medusa's order filters.
   * @param pagination How many to read, and from where.
   * @returns The orders, newest first.
   */
  async list(
    filters: Record<string, unknown>,
    pagination: { take?: number; skip?: number } = {},
  ): Promise<StoreOrder[]> {
    const { data } = await this.query().graph({
      entity: "order",
      fields: FIELDS,
      filters,
      pagination: { ...pagination, order: { created_at: "DESC" } },
    });
    const orders = data as unknown as Record<string, unknown>[];
    const components = await this.componentVariants(
      orders.flatMap((order) => order.items as RawItem[]),
    );
    return orders.map((order) => toStoreOrder(order, components));
  }

  /**
   * Find the variants that bundles are made of.
   *
   * @param items The order items.
   * @returns The variant id of each component SKU.
   */
  private async componentVariants(items: RawItem[]): Promise<Map<string, string>> {
    const skus = new Set(
      items.flatMap((item) =>
        (item.variant?.inventory_items ?? []).flatMap(({ inventory }) =>
          inventory?.sku && inventory.sku !== item.variant?.sku ? [inventory.sku] : [],
        ),
      ),
    );
    if (skus.size === 0) return new Map();
    const { data } = await this.query().graph({
      entity: "variant",
      fields: ["id", "sku"],
      filters: { sku: [...skus] },
    });
    return new Map((data as { id: string; sku: string }[]).map(({ id, sku }) => [sku, id]));
  }

  /** @returns Medusa's query engine. */
  private query() {
    return this.container.resolve(ContainerRegistrationKeys.QUERY);
  }
}

/**
 * Convert Medusa's order into the one Moduler reads.
 *
 * @param raw The order.
 * @param components The variant of each bundle component, by SKU.
 * @returns The order.
 */
function toStoreOrder(raw: Record<string, unknown>, components: Map<string, string>): StoreOrder {
  const items = raw.items as RawItem[];
  const address = (raw.shipping_address ?? {}) as Record<string, string | null>;
  const metadata = (raw.metadata ?? {}) as Record<string, unknown>;
  const methods = (raw.shipping_methods ?? []) as {
    data?: { method_code?: string };
    subtotal?: number;
    discount_subtotal?: number;
  }[];
  const collections = (raw.payment_collections ?? []) as {
    payments?: {
      id: string;
      provider_id: string;
      amount: number;
      captured_at: string | null;
      canceled_at: string | null;
      refunds?: { id: string; amount: number; created_at: string }[];
    }[];
  }[];
  return {
    id: raw.id as string,
    number: raw.display_id as number,
    email: (raw.email as string | null) ?? "",
    locale: (raw.locale as string | null) ?? (metadata.locale as string | undefined) ?? null,
    status: raw.status as string,
    createdAt: new Date(raw.created_at as string),
    currencyCode: raw.currency_code as string,
    customerId: (raw.customer_id as string | null) ?? null,
    subjectId: subjectOf(metadata, raw.id as string),
    userAgent: (metadata?.[USER_AGENT_KEY] as string | undefined) ?? null,
    metadata,
    // Medusa writes a cancellation as a credit that brings the total to zero.
    total: Number(raw.total) + Number(raw.credit_line_total ?? 0),
    netTotal: [...items, ...methods].reduce(
      (sum, row) => sum + Number(row.subtotal ?? 0) - Number(row.discount_subtotal ?? 0),
      0,
    ),
    shippingMethodCode: methods[0]?.data?.method_code ?? "",
    productIds: [...new Set(items.map((item) => item.product_id))],
    itemsTotal: items.reduce(
      (sum, item) => sum + Number(item.unit_price) * Number(item.quantity),
      0,
    ),
    weightG: items.reduce(
      (sum, item) => sum + (item.variant?.weight ?? 0) * Number(item.quantity),
      0,
    ),
    recipient: {
      firstName: address.first_name ?? "",
      lastName: address.last_name ?? "",
      ...(address.company && { company: address.company }),
      address1: address.address_1 ?? "",
      ...(address.address_2 && { address2: address.address_2 }),
      postalCode: address.postal_code ?? "",
      city: address.city ?? "",
      ...(address.province && { province: address.province }),
      countryCode: address.country_code ?? "",
      ...(address.phone && { phone: address.phone }),
    },
    items: items.flatMap((item) => shippedVariants(item, components)),
    lines: items.map((item) => ({
      id: item.id,
      productId: item.product_id,
      variantId: item.variant_id,
      title: item.product_title ?? item.title,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price),
      netTotal: Number(item.subtotal ?? 0) - Number(item.discount_subtotal ?? 0),
    })),
    payments: collections.flatMap(({ payments = [] }) =>
      payments.map((payment) => ({
        id: payment.id,
        providerId: payment.provider_id,
        amount: Number(payment.amount),
        captured: Boolean(payment.captured_at),
        canceled: Boolean(payment.canceled_at),
        refunds: (payment.refunds ?? []).map((refund) => ({
          id: refund.id,
          amount: Number(refund.amount),
          createdAt: new Date(refund.created_at),
        })),
      })),
    ),
  };
}

/**
 * List what must be shipped for an item: itself, or the components of a bundle.
 *
 * @param item The order item.
 * @param components The variant of each component, by SKU.
 * @returns The variants and quantities.
 */
function shippedVariants(item: RawItem, components: Map<string, string>): PaidOrder["items"] {
  const quantity = Number(item.quantity);
  const parts = (item.variant?.inventory_items ?? []).flatMap((link) => {
    const variantId = link.inventory?.sku ? components.get(link.inventory.sku) : undefined;
    return variantId
      ? [{ lineItemId: item.id, variantId, quantity: quantity * link.required_quantity }]
      : [];
  });
  return parts.length > 0 ? parts : [{ lineItemId: item.id, variantId: item.variant_id, quantity }];
}
