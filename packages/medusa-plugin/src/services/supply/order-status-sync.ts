import { type FulfilmentStage, SupplierError, type SupplierOrderSnapshot } from "@moduler/config";
import type SupplyModuleService from "../../modules/supply/service";
import type { StageSource } from "../../modules/supply/types";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import { stageEventId } from "../events/event-ids";
import type { EventPublisher } from "../events/event-publisher";
import type { SupplierGatewayRegistry } from "./gateway-registry";
import type { PaidOrderReader } from "./paid-order";

interface Dependencies {
  supply: SupplyModuleService;
  gateways: Pick<SupplierGatewayRegistry, "forKey">;
  orders: PaidOrderReader;
  events: Pick<EventPublisher, "publish">;
  alerts: Pick<OperatorAlerts, "raise">;
  adapterKey: string;
  /** Runs once per stage reached, for example to start the return window of a delivered order. */
  onStage?: (orderId: string, stage: FulfilmentStage, occurredAt: Date) => Promise<void>;
}

/** Keeps order stages in step with the supplier. */
export class OrderStatusSync {
  /** @param deps The services the sync relies on. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Refresh an order after a supplier callback. The callback is only a signal: the state
   * is read back from the supplier.
   *
   * @param supplierRef The supplier's reference.
   * @returns False when no order has this reference.
   */
  async onSupplierUpdate(supplierRef: string): Promise<boolean> {
    const [order] = await this.deps.supply.listSupplierOrders({ supplier_ref: supplierRef });
    if (!order) return false;
    await this.refresh(order.id, supplierRef, "callback");
    return true;
  }

  /**
   * Refresh every order that is not delivered yet.
   *
   * @returns How many orders were read, and how many could not be.
   */
  async pollOpenOrders(): Promise<{ polled: number; failed: number }> {
    const { supply, gateways, adapterKey } = this.deps;
    if (!gateways.forKey(adapterKey).capabilities().tracking) return { polled: 0, failed: 0 };
    const open = await supply.listSupplierOrders({
      handoff_status: "SUBMITTED",
      stage: ["RECEIVED", "PREPARING", "SHIPPED"],
    });
    let failed = 0;
    for (const { id, supplier_ref } of open) {
      try {
        await this.refresh(id, supplier_ref!, "poll");
      } catch (error) {
        if (!(error instanceof SupplierError)) throw error;
        failed += 1;
      }
    }
    return { polled: open.length, failed };
  }

  /**
   * Apply what an operator read in the supplier's portal.
   *
   * @param supplierOrderId The supplier order.
   * @param snapshot The state entered.
   * @param operatorId Who entered it.
   */
  async onOperatorUpdate(
    supplierOrderId: string,
    snapshot: SupplierOrderSnapshot,
    operatorId: string,
  ): Promise<void> {
    await this.apply(supplierOrderId, snapshot, "operator", operatorId);
  }

  /**
   * Read an order at the supplier and apply its state.
   *
   * @param supplierOrderId The supplier order.
   * @param supplierRef The supplier's reference.
   * @param source What triggered the reading.
   * @throws {SupplierError} If the supplier cannot be read.
   */
  private async refresh(
    supplierOrderId: string,
    supplierRef: string,
    source: StageSource,
  ): Promise<void> {
    const gateway = this.deps.gateways.forKey(this.deps.adapterKey);
    await this.apply(supplierOrderId, await gateway.getOrderSnapshot(supplierRef), source);
  }

  /**
   * Store a snapshot, then publish and alert on what changed.
   *
   * @param supplierOrderId The supplier order.
   * @param snapshot The new state.
   * @param source Where it comes from.
   * @param operatorId Who entered it, when by hand.
   */
  private async apply(
    supplierOrderId: string,
    snapshot: SupplierOrderSnapshot,
    source: StageSource,
    operatorId?: string,
  ): Promise<void> {
    const { supply, orders, events, alerts, onStage } = this.deps;
    const outcome = await supply.applyOrderSnapshot({
      supplierOrderId,
      snapshot,
      source,
      operatorId,
    });
    if (!outcome.stage && !outcome.holdStarted) return;
    const order = await orders.read(outcome.orderId);
    if (!order) return;

    if (outcome.holdStarted) {
      await alerts.raise({
        title: "The supplier put an order on hold",
        description: `Order ${order.number}: ${snapshot.holdReason ?? "no reason given"}`,
      });
    }
    if (!outcome.stage) return;
    const occurredAt = snapshot.occurredAt ?? new Date();
    const about = { subjectId: order.subjectId, customerId: order.customerId, occurredAt };
    const reference = { order_id: order.id, order_number: order.number };
    await events.publish({
      ...about,
      name: "order.stage_changed",
      eventId: stageEventId(order.id, outcome.stage),
      properties: { ...reference, stage: outcome.stage },
    });
    if (outcome.stage === "SHIPPED") {
      await events.publish({ ...about, name: "order.shipped", properties: reference });
    }
    if (outcome.stage === "DELIVERED") {
      await events.publish({
        ...about,
        name: "order.delivered",
        properties: { ...reference, product_ids: order.productIds },
      });
    }
    await onStage?.(order.id, outcome.stage, occurredAt);
  }
}
