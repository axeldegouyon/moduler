import { SupplierError, type SupplierOrderRequest } from "@moduler/config";
import { MedusaError } from "@medusajs/framework/utils";
import type SupplyModuleService from "../../modules/supply/service";
import type { SupplierOrderRecord } from "../../modules/supply/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import { stageEventId } from "../events/event-ids";
import type { EventPublisher } from "../events/event-publisher";
import type { SupplierGatewayRegistry } from "./gateway-registry";
import type { PaidOrder, PaidOrderReader } from "./paid-order";
import type { ShippingQuoteService } from "./shipping-quotes";

interface Dependencies {
  supply: SupplyModuleService;
  gateways: Pick<SupplierGatewayRegistry, "forKey">;
  quotes: Pick<ShippingQuoteService, "quote">;
  orders: PaidOrderReader;
  events: Pick<EventPublisher, "publish">;
  alerts: Pick<OperatorAlerts, "raise">;
  adapterKey: string;
}

/** Hours after which an order that was not handed off is an incident. */
const STUCK_AFTER_HOURS = 12;

/** Sends paid orders to the supplier, or to the operator's queue when that fails. */
export class OrderRouting {
  /** @param deps The services routing relies on. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Route a paid order. Calling it again for the same order changes nothing.
   *
   * @param orderId The order whose payment is captured.
   * @returns The supplier order.
   * @throws {MedusaError} If the order does not exist or cannot be mapped to the supplier.
   */
  async route(orderId: string): Promise<SupplierOrderRecord> {
    const order = await this.readOrder(orderId);
    const supplierOrder = await this.createSupplierOrder(order);
    if (supplierOrder.handoff_status === "PENDING" && supplierOrder.attempts === 0) {
      await this.handOff(supplierOrder, order);
    }
    return (await this.deps.supply.retrieveSupplierOrder(supplierOrder.id)) as SupplierOrderRecord;
  }

  /**
   * Try again the orders whose last attempt failed.
   *
   * @returns How many were tried.
   */
  async retryPending(): Promise<number> {
    const pending = await this.deps.supply.listSupplierOrders({ handoff_status: "PENDING" });
    for (const supplierOrder of pending) {
      const order = await this.readOrder(supplierOrder.order_id);
      await this.handOff(supplierOrder as SupplierOrderRecord, order);
    }
    return pending.length;
  }

  /**
   * Alert on the orders still not handed off after twelve hours.
   *
   * @param now The current time.
   */
  async alertStuck(now: Date = new Date()): Promise<void> {
    const limit = now.getTime() - STUCK_AFTER_HOURS * 3_600_000;
    const stuck = await this.deps.supply.listSupplierOrders({
      handoff_status: ["PENDING", "IN_MANUAL_QUEUE"],
      created_at: { $gte: new Date(limit - 3_600_000), $lt: new Date(limit) },
    } as never);
    for (const { order_id } of stuck) {
      const order = await this.deps.orders.read(order_id);
      await this.deps.alerts.raise({
        title: "An order is waiting to be placed",
        description: `Order ${order?.number ?? order_id} is not at the supplier after ${STUCK_AFTER_HOURS} hours`,
      });
    }
  }

  /**
   * Record that an operator placed an order in the supplier's portal.
   *
   * @param supplierOrderId The supplier order, in the queue.
   * @param supplierRef The supplier's reference.
   * @param operatorId Who placed it.
   */
  async markPlacedByHand(
    supplierOrderId: string,
    supplierRef: string,
    operatorId: string,
  ): Promise<void> {
    const saved = await this.deps.supply.markSubmitted(supplierOrderId, supplierRef, {
      source: "operator",
      operatorId,
    });
    await this.publishReceived(await this.readOrder(saved.order_id));
  }

  /**
   * Send an order to the supplier once, and record the outcome.
   *
   * @param supplierOrder The pending supplier order.
   * @param order The paid order.
   */
  private async handOff(supplierOrder: SupplierOrderRecord, order: PaidOrder): Promise<void> {
    const { supply, gateways, alerts, adapterKey } = this.deps;
    let ref: string;
    try {
      const request = await this.toRequest(supplierOrder, order);
      ({ ref } = await gateways.forKey(adapterKey).placeOrder(request));
    } catch (error) {
      const known = error instanceof SupplierError;
      const status = await supply.recordHandoffFailure(supplierOrder.id, {
        // An unknown error may quote the request, which holds the customer's address.
        message: known ? error.message : `Unexpected ${(error as Error).name}`,
        retryable: known ? error.retryable : true,
      });
      if (status === "IN_MANUAL_QUEUE") {
        await alerts.raise({
          title: "An order needs to be placed by hand",
          description: `Order ${order.number} could not be sent to the supplier`,
        });
      }
      return;
    }
    await supply.markSubmitted(supplierOrder.id, ref, { source: "callback" });
    await this.publishReceived(order);
  }

  /**
   * Create the supplier order with the costs of the day.
   *
   * @param order The paid order.
   * @returns The supplier order, new or existing.
   * @throws {MedusaError} If the method or a variant is not mapped to the supplier.
   */
  private async createSupplierOrder(order: PaidOrder): Promise<SupplierOrderRecord> {
    const { supply, quotes, adapterKey } = this.deps;
    const [supplier] = await supply.listSuppliers({ adapter_key: adapterKey });
    const products = await supply.listSupplierProducts({
      supplier_id: supplier?.id,
      variant_id: order.items.map((item) => item.variantId),
    });
    const byVariant = new Map(products.map((product) => [product.variant_id, product]));
    const unmapped = order.items.filter((item) => !byVariant.has(item.variantId));
    if (unmapped.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Variants without a supplier SKU: ${unmapped.map((item) => item.variantId).join(", ")}`,
      );
    }
    const quote = await quotes.quote(
      {
        countryCode: order.recipient.countryCode,
        currencyCode: order.currencyCode,
        weightG: order.weightG,
        total: order.itemsTotal,
      },
      order.shippingMethodCode,
    );
    if (!quote) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `No supplier rate for method ${order.shippingMethodCode}`,
      );
    }
    return supply.createPendingOrder({
      orderId: order.id,
      shippingMethodId: quote.methodId,
      shippingCost: quote.cost,
      currencyCode: order.currencyCode,
      estimate: quote.estimate,
      idempotencyKey: `order:${order.id}`,
      lines: order.items.map((item) => {
        const product = byVariant.get(item.variantId)!;
        return {
          orderLineItemId: item.lineItemId,
          supplierProductId: product.id,
          quantity: item.quantity,
          unitCost: Number(product.unit_cost),
          currencyCode: product.currency_code,
        };
      }),
    });
  }

  /**
   * Build the supplier's request with fulfilment fields only.
   *
   * @param supplierOrder The supplier order.
   * @param order The paid order.
   * @returns The request.
   */
  private async toRequest(
    supplierOrder: SupplierOrderRecord,
    order: PaidOrder,
  ): Promise<SupplierOrderRequest> {
    const lines = await this.deps.supply.listSupplierOrderLines(
      { supplier_order_id: supplierOrder.id },
      { relations: ["supplier_product"] },
    );
    const quantities = new Map<string, number>();
    for (const { supplier_product, quantity } of lines) {
      const sku = supplier_product.supplier_sku;
      quantities.set(sku, (quantities.get(sku) ?? 0) + quantity);
    }
    return {
      idempotencyKey: supplierOrder.idempotency_key,
      reference: String(order.number),
      shippingMethodCode: order.shippingMethodCode,
      recipient: order.recipient,
      lines: [...quantities].map(([supplierSku, quantity]) => ({ supplierSku, quantity })),
    };
  }

  /**
   * Tell the sinks that the supplier has the order.
   *
   * @param order The paid order.
   */
  private async publishReceived(order: PaidOrder): Promise<void> {
    await this.deps.events.publish({
      name: "order.stage_changed",
      eventId: stageEventId(order.id, "RECEIVED"),
      subjectId: order.subjectId,
      customerId: order.customerId,
      properties: { order_id: order.id, order_number: order.number, stage: "RECEIVED" },
    });
  }

  /**
   * Read an order.
   *
   * @param orderId The order.
   * @returns The order.
   * @throws {MedusaError} If it does not exist.
   */
  private async readOrder(orderId: string): Promise<PaidOrder> {
    const order = await this.deps.orders.read(orderId);
    if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, `Order ${orderId} not found`);
    return order;
  }
}
