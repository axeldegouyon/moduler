import { type StoreConfig, SupplierError, type SupplierOrderRequest } from "@modulerjs/config";
import { MedusaError } from "@medusajs/framework/utils";
import type SupplyModuleService from "../../modules/supply/service";
import type { SupplierOrderRecord } from "../../modules/supply/service";
import { isAlertDue, type OperatorAlerts } from "../alerts/operator-alerts";
import { runEach } from "../../lib/run-each";
import { stageEventId } from "../events/event-ids";
import type { EventPublisher } from "../events/event-publisher";
import type { OrderLock } from "../orders/order-lock";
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
  lock: Pick<OrderLock, "run">;
  settings: Pick<StoreConfig["supplier"], "adapterKey" | "handoffAttempts" | "alertAfterHours">;
}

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
   * @throws {AggregateError} If some could not be tried, once the others have been.
   */
  async retryPending(): Promise<number> {
    const { supply, lock } = this.deps;
    const pending = await supply.listSupplierOrders({ handoff_status: "PENDING" });
    await runEach(
      pending.map(
        ({ id, order_id }) =>
          () =>
            lock.run(order_id, async () => {
              // It may have been sent or cancelled while this run waited for the lock.
              const supplierOrder = (await supply.retrieveSupplierOrder(id)) as SupplierOrderRecord;
              if (supplierOrder.handoff_status !== "PENDING") return;
              await this.handOff(supplierOrder, await this.readOrder(order_id));
            }),
      ),
    );
    return pending.length;
  }

  /**
   * Alert on the orders still not handed off after the store's delay, then once a day while
   * they wait. What was already told is kept with the order, so a skipped run loses nothing.
   *
   * @param now The current time.
   * @throws {AggregateError} If some orders could not be read, once the others have been.
   */
  async alertStuck(now: Date = new Date()): Promise<void> {
    const { alertAfterHours } = this.deps.settings;
    const limit = now.getTime() - alertAfterHours * 3_600_000;
    const stuck = await this.deps.supply.listSupplierOrders({
      handoff_status: ["PENDING", "IN_MANUAL_QUEUE"],
      created_at: { $lt: new Date(limit) },
    } as never);
    const due = stuck.filter(({ alerted_at }) => isAlertDue(alerted_at, now));
    await runEach(
      due.map(({ id, order_id }) => async () => {
        const order = await this.deps.orders.read(order_id);
        await this.deps.alerts.raise("orderWaiting", {
          number: order?.number ?? order_id,
          hours: alertAfterHours,
        });
        await this.deps.supply.updateSupplierOrders({ id, alerted_at: now });
      }),
    );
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
    const { supply, gateways, alerts, settings } = this.deps;
    let ref: string;
    try {
      const request = await this.toRequest(supplierOrder, order);
      ({ ref } = await gateways.forKey(settings.adapterKey).placeOrder(request));
    } catch (error) {
      const known = error instanceof SupplierError;
      const status = await supply.recordHandoffFailure(
        supplierOrder.id,
        {
          // An unknown error may quote the request, which holds the customer's address.
          message: known ? error.message : `Unexpected ${(error as Error).name}`,
          retryable: known ? error.retryable : true,
        },
        settings.handoffAttempts,
      );
      if (status === "IN_MANUAL_QUEUE") {
        await alerts.raise("orderByHand", { number: order.number });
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
    const { supply, quotes, settings } = this.deps;
    const [supplier] = await supply.listSuppliers({ adapter_key: settings.adapterKey });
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
