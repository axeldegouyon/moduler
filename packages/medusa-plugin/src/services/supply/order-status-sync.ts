import { type FulfilmentStage, SupplierError, type SupplierOrderSnapshot } from "@modulerjs/config";
import type SupplyModuleService from "../../modules/supply/service";
import type { StageSource } from "../../modules/supply/types";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import { stableUuid } from "../../lib/subject";
import { stageEventId } from "../events/event-ids";
import type { EventPublisher } from "../events/event-publisher";
import type { PaidOrderReader } from "./paid-order";
import type { Suppliers } from "./suppliers";

interface Dependencies {
  supply: SupplyModuleService;
  suppliers: Pick<Suppliers, "ofOrder" | "gateway">;
  orders: PaidOrderReader;
  events: Pick<EventPublisher, "publish">;
  alerts: Pick<OperatorAlerts, "raise">;
  /** Runs before a stage is saved, and again if saving fails, so it must be safe to repeat. */
  onStage?: (orderId: string, stage: FulfilmentStage, occurredAt: Date) => Promise<void>;
  /** Runs after a stage is saved. A failure raises an alert and changes nothing else. */
  afterStage?: (orderId: string, stage: FulfilmentStage) => Promise<void>;
}

/** Keeps order stages in step with the supplier. */
export class OrderStatusSync {
  /** @param deps The services the sync relies on. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Refresh an order after a supplier callback. The callback is only a signal: the state
   * is read back from the supplier.
   *
   * @param supplierId The supplier who calls.
   * @param supplierRef Their reference.
   * @returns False when they have no order with this reference.
   */
  async onSupplierUpdate(supplierId: string, supplierRef: string): Promise<boolean> {
    const [order] = await this.deps.supply.listSupplierOrders({
      supplier_ref: supplierRef,
      shipping_method: { supplier_id: supplierId },
    } as never);
    if (!order) return false;
    await this.refresh(order.id, supplierRef, "callback");
    return true;
  }

  /**
   * Refresh every order that is not delivered yet, at the supplier who has it.
   *
   * @returns How many orders were read, and how many could not be.
   */
  async pollOpenOrders(): Promise<{ polled: number; failed: number }> {
    const { supply, alerts } = this.deps;
    const open = await supply.listSupplierOrders({
      handoff_status: "SUBMITTED",
      stage: ["RECEIVED", "PREPARING", "SHIPPED"],
    });
    let polled = 0;
    let failed = 0;
    for (const { id, supplier_ref } of open) {
      try {
        if (await this.refresh(id, supplier_ref!, "poll")) polled += 1;
      } catch (error) {
        polled += 1;
        failed += 1;
        if (error instanceof SupplierError) continue;
        await alerts.raise("progressNotSaved", { id, error: (error as Error).message });
      }
    }
    return { polled, failed };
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
   * @returns False when the supplier cannot tell, so that an operator enters the progress.
   * @throws {SupplierError} If the supplier cannot be read.
   */
  private async refresh(
    supplierOrderId: string,
    supplierRef: string,
    source: StageSource,
  ): Promise<boolean> {
    const { suppliers } = this.deps;
    const gateway = suppliers.gateway(await suppliers.ofOrder(supplierOrderId));
    if (!gateway.capabilities().tracking) return false;
    await this.apply(supplierOrderId, await gateway.getOrderSnapshot(supplierRef), source);
    return true;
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
    const { supply, orders, alerts, afterStage } = this.deps;
    const outcome = await supply.applyOrderSnapshot(
      { supplierOrderId, snapshot, source, operatorId },
      ({ orderId, stage }) => this.announce(orderId, stage, snapshot.occurredAt ?? new Date()),
    );
    if (!outcome.stage && !outcome.holdStarted) return;
    const order = await orders.read(outcome.orderId);
    if (!order) return;

    if (outcome.holdStarted) {
      await alerts.raise("orderOnHold", {
        number: order.number,
        reason: snapshot.holdReason ?? "–",
      });
    }
    if (!outcome.stage) return;
    try {
      await afterStage?.(order.id, outcome.stage);
    } catch (error) {
      await alerts.raise("progressNotShown", {
        number: order.number,
        stage: outcome.stage,
        error: (error as Error).message,
      });
    }
  }

  /**
   * Publish a stage. Its events have fixed ids, so repeating it publishes them once.
   *
   * @param orderId The order.
   * @param stage The stage reached, if any.
   * @param occurredAt When.
   */
  private async announce(
    orderId: string,
    stage: FulfilmentStage | null,
    occurredAt: Date,
  ): Promise<void> {
    const { orders, events, onStage } = this.deps;
    const order = stage && (await orders.read(orderId));
    if (!order) return;
    const about = { subjectId: order.subjectId, customerId: order.customerId, occurredAt };
    const reference = { order_id: order.id, order_number: order.number };
    await events.publish({
      ...about,
      name: "order.stage_changed",
      eventId: stageEventId(order.id, stage),
      properties: { ...reference, stage },
    });
    if (stage === "SHIPPED") {
      await events.publish({
        ...about,
        name: "order.shipped",
        eventId: stableUuid(`order.shipped:${order.id}`),
        properties: reference,
      });
    }
    if (stage === "DELIVERED") {
      await events.publish({
        ...about,
        name: "order.delivered",
        eventId: stableUuid(`order.delivered:${order.id}`),
        properties: { ...reference, product_ids: order.productIds },
      });
    }
    await onStage?.(order.id, stage, occurredAt);
  }
}
