import {
  beginReturnOrderWorkflow,
  cancelOrderWorkflow,
  cancelReturnRequestWorkflow,
  confirmReturnRequestWorkflow,
  refundPaymentWorkflow,
  requestItemReturnWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { SupplierError } from "@modulerjs/config";
import { cents } from "../../lib/money";
import { stableUuid } from "../../lib/subject";
import type AffiliatesModuleService from "../../modules/affiliates/service";
import type DisputesModuleService from "../../modules/disputes/service";
import type SupplyModuleService from "../../modules/supply/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import { stageEventId } from "../events/event-ids";
import type { EventPublisher } from "../events/event-publisher";
import type { OrderLock } from "./order-lock";
import type { OrderReader, StoreOrder } from "../store/order-reader";
import type { Suppliers } from "../supply/suppliers";

interface Dependencies {
  container: MedusaContainer;
  supply: SupplyModuleService;
  affiliates: AffiliatesModuleService;
  suppliers: Pick<Suppliers, "ofOrder" | "gateway">;
  orders: OrderReader;
  events: Pick<EventPublisher, "publish">;
  alerts: Pick<OperatorAlerts, "raise">;
  lock: Pick<OrderLock, "run">;
  disputes: Pick<DisputesModuleService, "listPaymentDisputes">;
}

export interface ReturnItem {
  id: string;
  quantity: number;
}

/** Cancels, returns and refunds orders, at the supplier and in Medusa. */
export class OrderChanges {
  /** @param deps The services it relies on. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Cancel an order that is not shipped yet and refund its payment.
   *
   * @param orderId The order.
   * @param operatorId Who cancels it; empty when the customer withdraws.
   * @throws {MedusaError} If the order is already shipped.
   */
  async cancelBeforeDispatch(orderId: string, operatorId?: string): Promise<void> {
    await this.cancelAtSupplier(orderId, operatorId);
    const order = await this.deps.orders.read(orderId);
    if (!order || order.status === "canceled") return;
    await cancelOrderWorkflow(this.deps.container).run({
      input: { order_id: orderId, canceled_by: operatorId, no_notification: true },
    });
    await this.onRefunded(orderId);
  }

  /**
   * Cancel the supplier order, or ask an operator to do it. Repeating it changes nothing.
   *
   * @param orderId The order.
   * @param operatorId Who cancels it.
   * @throws {MedusaError} If the order is already shipped.
   */
  async cancelAtSupplier(orderId: string, operatorId?: string): Promise<void> {
    const { supply, events, orders, lock } = this.deps;
    // The same lock as routing: an order is never sent while it is being cancelled.
    await lock.run(orderId, async () => {
      const [supplierOrder] = await supply.listSupplierOrders({ order_id: orderId });
      if (!supplierOrder || supplierOrder.handoff_status === "CANCELLED") return;
      if (supplierOrder.stage === "SHIPPED" || supplierOrder.stage === "DELIVERED") {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "A shipped order cannot be cancelled; open a return instead",
        );
      }
      const order = await orders.read(orderId);
      if (supplierOrder.supplier_ref) {
        await this.askSupplierToCancel(
          supplierOrder.id,
          supplierOrder.supplier_ref,
          order?.number ?? 0,
        );
      }
      await supply.cancelSupplierOrder(supplierOrder.id, {
        source: "operator",
        operatorId,
      });
      if (!order) return;
      await events.publish({
        name: "order.stage_changed",
        eventId: stageEventId(orderId, "CANCELLED"),
        subjectId: order.subjectId,
        customerId: order.customerId,
        properties: { order_id: order.id, order_number: order.number, stage: "CANCELLED" },
      });
    });
  }

  /**
   * Open a return for shipped items. The refund follows when the items are received.
   *
   * @param orderId The order.
   * @param items The order lines and quantities.
   * @returns The Medusa return.
   * @throws {MedusaError} If the items were not shipped or are already being returned.
   */
  async requestReturn(orderId: string, items: ReturnItem[]): Promise<string> {
    const { container, orders } = this.deps;
    const [store] = await container.resolve(Modules.STORE).listStores();
    const { result } = await beginReturnOrderWorkflow(container).run({
      input: { order_id: orderId, location_id: store.default_location_id ?? undefined },
    });
    const returnId = result.return_id!;
    try {
      await requestItemReturnWorkflow(container).run({ input: { return_id: returnId, items } });
      await confirmReturnRequestWorkflow(container).run({ input: { return_id: returnId } });
    } catch (error) {
      await cancelReturnRequestWorkflow(container).run({ input: { return_id: returnId } });
      throw error;
    }
    const order = (await orders.read(orderId))!;
    const instructions = await this.returnAtSupplier(order, items);
    if (instructions) {
      await container
        .resolve(Modules.ORDER)
        .updateReturns([{ selector: { id: returnId }, data: { metadata: { instructions } } }]);
    }
    return returnId;
  }

  /**
   * Refund a return that was received. When nothing is kept, the shipping is refunded too.
   *
   * @param orderId The order.
   * @param returnId The return.
   */
  async refundReceived(orderId: string, returnId: string): Promise<void> {
    const { container, orders } = this.deps;
    const [order, { data }] = await Promise.all([
      orders.read(orderId),
      container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "order",
        fields: ["summary", "items.quantity", "items.detail.return_received_quantity"],
        filters: { id: orderId },
      }),
    ]);
    if (!order) return;
    const [row] = data as unknown as {
      summary: { pending_difference: number };
      items: { quantity: number; detail: { return_received_quantity: number } }[];
    }[];
    const keptNothing = row.items.every(
      (item) => Number(item.detail.return_received_quantity) >= Number(item.quantity),
    );
    let due = keptNothing ? paidTotal(order) : Math.max(-Number(row.summary.pending_difference), 0);
    for (const payment of order.payments.filter((candidate) => candidate.captured)) {
      const refundable = cents(
        payment.amount - payment.refunds.reduce((sum, refund) => sum + refund.amount, 0),
      );
      const amount = Math.min(due, refundable);
      if (amount <= 0) continue;
      await refundPaymentWorkflow(container).run({
        input: {
          payment_id: payment.id,
          amount,
          note: "Return received",
          idempotency_key: `return:${returnId}:${payment.id}`,
        },
      });
      due = cents(due - amount);
    }
  }

  /**
   * Publish the refunds of an order, and take back the commission on them and on the payments
   * that were lost in a dispute.
   *
   * @param orderId The order.
   */
  async onRefunded(orderId: string): Promise<void> {
    const { orders, events, affiliates, disputes } = this.deps;
    const [order, lost] = await Promise.all([
      orders.read(orderId),
      disputes.listPaymentDisputes({ order_id: orderId, status: "LOST" }, { take: null as never }),
    ]);
    // A cancelled order has a total of zero, so shares are computed on what was paid.
    const paid = order ? paidTotal(order) : 0;
    if (!order || paid <= 0) return;
    const base = order.lines.reduce((sum, line) => sum + line.netTotal, 0);
    const refunds = order.payments.flatMap((payment) => payment.refunds);
    const returned = [...lost, ...refunds].reduce((sum, { amount }) => sum + Number(amount), 0);
    const takeBack = (id: string, amount: number) =>
      affiliates.reverseCommission({
        orderId,
        refundId: id,
        refundedBase: cents((base * amount) / paid),
        remainingBase: cents(base * Math.max(1 - returned / paid, 0)),
      });
    for (const { id, amount } of lost) await takeBack(id, Number(amount));
    for (const refund of refunds) {
      await takeBack(refund.id, refund.amount);
      await events.publish({
        name: "order.refunded",
        eventId: stableUuid(`order.refunded:${refund.id}`),
        subjectId: order.subjectId,
        customerId: order.customerId,
        properties: {
          order_id: order.id,
          order_number: order.number,
          refund_id: refund.id,
          value: refund.amount,
          currency: order.currencyCode,
        },
      });
    }
  }

  /**
   * Cancel at the supplier, falling back to an operator when it cannot be done by API.
   *
   * @param supplierOrderId The supplier order.
   * @param supplierRef The supplier's reference.
   * @param orderNumber The order, for the alert.
   * @throws {MedusaError} If the supplier answers that it is too late.
   */
  private async askSupplierToCancel(
    supplierOrderId: string,
    supplierRef: string,
    orderNumber: number,
  ): Promise<void> {
    const { suppliers, alerts } = this.deps;
    try {
      const gateway = suppliers.gateway(await suppliers.ofOrder(supplierOrderId));
      if (gateway.capabilities().cancel) {
        await gateway.cancelOrder(supplierRef);
        return;
      }
    } catch (error) {
      if (error instanceof SupplierError && !error.retryable) {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "The supplier can no longer cancel this order",
        );
      }
    }
    await alerts.raise("cancelAtSupplier", { number: orderNumber, reference: supplierRef });
  }

  /**
   * Announce a return to the supplier, or ask an operator to do it.
   *
   * @param order The order.
   * @param items The returned lines.
   * @returns The supplier's instructions for the customer, if any.
   */
  private async returnAtSupplier(order: StoreOrder, items: ReturnItem[]): Promise<string | null> {
    const { supply, suppliers, alerts } = this.deps;
    const [supplierOrder] = await supply.listSupplierOrders(
      { order_id: order.id },
      { relations: ["lines", "lines.supplier_product"] },
    );
    if (supplierOrder?.supplier_ref) {
      const returned = new Map(items.map((item) => [item.id, item.quantity]));
      const ordered = new Map(order.lines.map((line) => [line.id, line.quantity]));
      const lines = supplierOrder.lines.flatMap((line) => {
        const quantity = returned.get(line.order_line_item_id);
        // A bundle has one supplier line per component, each for all the bundles ordered.
        const perUnit = line.quantity / (ordered.get(line.order_line_item_id) ?? 1);
        return quantity
          ? [{ supplierSku: line.supplier_product.supplier_sku, quantity: quantity * perUnit }]
          : [];
      });
      try {
        const gateway = suppliers.gateway(await suppliers.ofOrder(supplierOrder.id));
        if (gateway.capabilities().returns) {
          const created = await gateway.createReturn(supplierOrder.supplier_ref, lines);
          return created.instructions ?? null;
        }
      } catch (error) {
        if (!(error instanceof SupplierError)) throw error;
      }
    }
    await alerts.raise("returnAtSupplier", { number: order.number });
    return null;
  }
}

/** @param order An order. @returns What was captured for it, refunds included. */
function paidTotal(order: StoreOrder): number {
  return order.payments
    .filter((payment) => payment.captured)
    .reduce((sum, payment) => sum + payment.amount, 0);
}
