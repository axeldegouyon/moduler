import type { Context, InferTypeOf } from "@medusajs/framework/types";
import {
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import type { ShippingMethodSpec, ShippingRateSpec } from "@modulerjs/config";
import { lockKey, sql } from "../../lib/sql";
import { applySnapshot } from "./domain/fulfilment-stage";
import { type HandoffStatus, transitionHandoff } from "./domain/handoff-status";
import {
  OrderStageEvent,
  Shipment,
  ShippingRate,
  Supplier,
  SupplierOrder,
  SupplierOrderLine,
  SupplierProduct,
  SupplierShippingMethod,
  UnroutedOrder,
} from "./models";
import type {
  ApplySnapshotInput,
  PlaceSupplierOrderInput,
  RateChange,
  SnapshotOutcome,
  SyncReport,
} from "./types";

export type SupplierOrderRecord = InferTypeOf<typeof SupplierOrder>;
export type SupplierRecord = Pick<
  InferTypeOf<typeof Supplier>,
  "id" | "name" | "adapter_key" | "ship_from_country" | "settings" | "is_active"
>;

/** Longest error kept on a supplier order. */
const MAX_ERROR_LENGTH = 500;

/** Supplier orders, stages, shipments and local shipping rates. */
export default class SupplyModuleService extends MedusaService({
  OrderStageEvent,
  Shipment,
  ShippingRate,
  Supplier,
  SupplierOrder,
  SupplierOrderLine,
  SupplierProduct,
  SupplierShippingMethod,
  UnroutedOrder,
}) {
  /**
   * Remember that an order must reach the supplier. Repeating it changes nothing.
   *
   * @param orderId The order.
   * @param nextAttemptAt When the recovery job may take it over.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async expectRouting(
    orderId: string,
    nextAttemptAt: Date,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    await sql(
      sharedContext,
      `insert into unrouted_order (order_id, next_attempt_at) values (?, ?)
       on conflict (order_id) do nothing`,
      [orderId, nextAttemptAt],
    );
  }

  /**
   * Send the next orders to a supplier. Only one supplier is active at a time.
   *
   * @param id The supplier.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async activateSupplier(id: string, @MedusaContext() sharedContext: Context = {}): Promise<void> {
    // Plain SQL, because the unique index refuses two active rows even for a moment.
    await lockKey(sharedContext, "supplier.is_active");
    await sql(
      sharedContext,
      "update supplier set is_active = false, updated_at = now() where is_active and id <> ?",
      [id],
    );
    await sql(
      sharedContext,
      "update supplier set is_active = true, updated_at = now() where id = ? and not is_active",
      [id],
    );
  }

  /**
   * Create the supplier order of a paid order, once.
   *
   * @param input The order, its shipping choice and its supplier lines.
   * @param sharedContext Medusa's transaction context.
   * @returns The new supplier order, or the one already created with the same key.
   */
  @InjectTransactionManager()
  async createPendingOrder(
    input: PlaceSupplierOrderInput,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<SupplierOrderRecord> {
    // Serializes concurrent calls for one key, which a plain read-then-insert would not.
    await lockKey(sharedContext, input.idempotencyKey);
    const [existing] = await this.listSupplierOrders(
      { idempotency_key: input.idempotencyKey },
      { take: 1 },
      sharedContext,
    );
    if (existing) return existing as SupplierOrderRecord;

    const order = await this.createSupplierOrders(
      {
        order_id: input.orderId,
        shipping_method_id: input.shippingMethodId,
        shipping_cost: input.shippingCost,
        currency_code: input.currencyCode,
        estimated_delivery_from: input.estimate.from,
        estimated_delivery_to: input.estimate.to,
        idempotency_key: input.idempotencyKey,
      },
      sharedContext,
    );
    await this.createSupplierOrderLines(
      input.lines.map((line) => ({
        supplier_order_id: order.id,
        supplier_product_id: line.supplierProductId,
        order_line_item_id: line.orderLineItemId,
        quantity: line.quantity,
        unit_cost: line.unitCost,
        currency_code: line.currencyCode,
      })),
      sharedContext,
    );
    // Read back, because a created record does not carry the defaults set by the database.
    return this.retrieveOrder(order.id, sharedContext);
  }

  /**
   * Record that the supplier has the order, placed by the API or by an operator. Repeating
   * it with the same reference changes nothing.
   *
   * @param id The supplier order.
   * @param supplierRef The supplier's reference.
   * @param by How the order was placed, and by whom when by hand.
   * @param sharedContext Medusa's transaction context.
   * @returns The updated supplier order, at stage RECEIVED.
   * @throws {HandoffTransitionError} If the order was already submitted or cancelled.
   */
  @InjectTransactionManager()
  async markSubmitted(
    id: string,
    supplierRef: string,
    by: { source: "callback" | "operator"; operatorId?: string },
    @MedusaContext() sharedContext: Context = {},
  ): Promise<SupplierOrderRecord> {
    const order = await this.lockOrder(id, sharedContext);
    if (order.handoff_status === "SUBMITTED" && order.supplier_ref === supplierRef) return order;
    const now = new Date();
    await this.updateSupplierOrders(
      {
        id,
        handoff_status: transitionHandoff(order.handoff_status, "SUBMITTED"),
        supplier_ref: supplierRef,
        stage: "RECEIVED",
        submitted_at: now,
        last_error: null,
      },
      sharedContext,
    );
    await this.createOrderStageEvents(
      {
        supplier_order_id: id,
        stage: "RECEIVED",
        source: by.source,
        recorded_by: by.operatorId ?? null,
        occurred_at: now,
      },
      sharedContext,
    );
    return this.retrieveOrder(id, sharedContext);
  }

  /**
   * Count a failed hand-off, and move the order to the manual queue after the last one.
   *
   * @param id The supplier order.
   * @param failure The error, and whether trying again can help.
   * @param maxAttempts Failed attempts after which the order goes to the manual queue.
   * @param sharedContext Medusa's transaction context.
   * @returns The resulting hand-off status.
   */
  @InjectTransactionManager()
  async recordHandoffFailure(
    id: string,
    failure: { message: string; retryable: boolean },
    maxAttempts: number,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<HandoffStatus> {
    const order = await this.lockOrder(id, sharedContext);
    if (order.handoff_status !== "PENDING") return order.handoff_status;
    const attempts = order.attempts + 1;
    const exhausted = attempts >= maxAttempts || !failure.retryable;
    const status = exhausted ? transitionHandoff("PENDING", "IN_MANUAL_QUEUE") : "PENDING";
    await this.updateSupplierOrders(
      {
        id,
        attempts,
        handoff_status: status,
        last_error: failure.message.slice(0, MAX_ERROR_LENGTH),
      },
      sharedContext,
    );
    return status;
  }

  /**
   * Cancel a supplier order that is not shipped yet.
   *
   * @param id The supplier order.
   * @param by Who cancels it.
   * @param sharedContext Medusa's transaction context.
   * @throws {MedusaError} If the order is already shipped.
   * @throws {HandoffTransitionError} If the order is already cancelled.
   */
  @InjectTransactionManager()
  async cancelSupplierOrder(
    id: string,
    by: { source: "callback" | "operator"; operatorId?: string },
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    const order = await this.lockOrder(id, sharedContext);
    if (order.stage === "SHIPPED" || order.stage === "DELIVERED") {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "A shipped order cannot be cancelled; open a return instead",
      );
    }
    await this.updateSupplierOrders(
      {
        id,
        handoff_status: transitionHandoff(order.handoff_status, "CANCELLED"),
        stage: "CANCELLED",
        on_hold: false,
        hold_reason: null,
      },
      sharedContext,
    );
    await this.createOrderStageEvents(
      {
        supplier_order_id: id,
        stage: "CANCELLED",
        source: by.source,
        recorded_by: by.operatorId ?? null,
        occurred_at: new Date(),
      },
      sharedContext,
    );
  }

  /**
   * Apply the supplier's view of an order. A late or repeated snapshot changes nothing.
   *
   * @param input The supplier order, its snapshot and where the snapshot comes from.
   * @param beforeCommit Announces what changed. When it fails the change is not saved, so the
   *   next snapshot tries again; it must be safe to repeat.
   * @param sharedContext Medusa's transaction context.
   * @returns What changed, for the events and alerts that follow.
   */
  @InjectTransactionManager()
  async applyOrderSnapshot(
    input: ApplySnapshotInput,
    beforeCommit: (outcome: SnapshotOutcome) => Promise<void> = async () => undefined,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<SnapshotOutcome> {
    const { supplierOrderId: id, snapshot, source, operatorId } = input;
    const order = await this.lockOrder(id, sharedContext);
    const change = applySnapshot({ stage: order.stage, onHold: order.on_hold }, snapshot);
    const occurredAt = snapshot.occurredAt ?? new Date();

    await this.updateSupplierOrders(
      {
        id,
        supplier_status: snapshot.supplierStatus,
        on_hold: change.onHold,
        hold_reason: change.onHold ? (snapshot.holdReason ?? null) : null,
        ...(change.stage && { stage: change.stage }),
        ...(change.stage === "CANCELLED" && { handoff_status: "CANCELLED" as const }),
        ...(snapshot.plannedDeliveryAt && { planned_delivery_at: snapshot.plannedDeliveryAt }),
      },
      sharedContext,
    );
    if (change.stage) {
      await this.createOrderStageEvents(
        {
          supplier_order_id: id,
          stage: change.stage,
          supplier_status: snapshot.supplierStatus,
          source,
          recorded_by: operatorId ?? null,
          occurred_at: occurredAt,
        },
        sharedContext,
      );
    }

    const shipments = await this.listShipments({ supplier_order_id: id }, {}, sharedContext);
    const known = new Set(shipments.map((shipment) => shipment.tracking_number));
    const added = snapshot.trackings.filter((tracking) => !known.has(tracking.trackingNumber));
    if (added.length > 0) {
      await this.createShipments(
        added.map((tracking) => ({
          supplier_order_id: id,
          carrier: tracking.carrier,
          tracking_number: tracking.trackingNumber,
          tracking_url: tracking.trackingUrl ?? null,
          shipped_at: occurredAt,
        })),
        sharedContext,
      );
    }
    if (change.stage === "DELIVERED") {
      const delivered = await this.listShipments({ supplier_order_id: id }, {}, sharedContext);
      await this.updateShipments(
        delivered.map((shipment) => ({ id: shipment.id, delivered_at: occurredAt })),
        sharedContext,
      );
    }
    const outcome = {
      orderId: order.order_id,
      stage: change.stage,
      holdStarted: change.holdStarted,
      newTrackingNumbers: added.map((tracking) => tracking.trackingNumber),
    };
    await beforeCommit(outcome);
    return outcome;
  }

  /**
   * Replace the local shipping methods and rates of a supplier in one transaction, so
   * that checkout never reads half a rate table.
   *
   * @param supplierId The supplier.
   * @param table The methods and rates it returned.
   * @param alertPercent Cost change above which the operator is alerted.
   * @param sharedContext Medusa's transaction context.
   * @returns The counts and the changes to alert on.
   * @throws {MedusaError} If the table is empty or a rate names an unknown method.
   */
  @InjectTransactionManager()
  async replaceShippingRates(
    supplierId: string,
    table: { methods: ShippingMethodSpec[]; rates: ShippingRateSpec[] },
    alertPercent: number,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<SyncReport> {
    if (table.methods.length === 0 || table.rates.length === 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The supplier returned no shipping rate; the previous rates are kept",
      );
    }
    const existing = await this.listSupplierShippingMethods(
      { supplier_id: supplierId },
      { relations: ["rates"] },
      sharedContext,
    );
    const byCode = new Map(existing.map((method) => [method.supplier_code, method]));
    const offered = new Set(table.methods.map((method) => method.code));
    const idByCode = new Map<string, string>();

    for (const spec of table.methods) {
      const known = byCode.get(spec.code);
      const values = { name: spec.name, is_active: true };
      const saved = known
        ? await this.updateSupplierShippingMethods({ id: known.id, ...values }, sharedContext)
        : await this.createSupplierShippingMethods(
            { supplier_id: supplierId, supplier_code: spec.code, ...values },
            sharedContext,
          );
      idByCode.set(spec.code, saved.id);
    }
    const withdrawn = existing.filter((method) => !offered.has(method.supplier_code));
    if (withdrawn.length > 0) {
      await this.updateSupplierShippingMethods(
        withdrawn.map((method) => ({ id: method.id, is_active: false })),
        sharedContext,
      );
    }

    const alerts: RateChange[] = [];
    for (const rate of table.rates) {
      const previous = byCode
        .get(rate.methodCode)
        ?.rates.find(
          (known) =>
            known.country_code === rate.countryCode && known.weight_from_g === rate.weightFromG,
        );
      const previousCost = previous ? Number(previous.cost_amount) : 0;
      if (previousCost <= 0) continue;
      const changePercent = ((rate.cost.amount - previousCost) / previousCost) * 100;
      if (Math.abs(changePercent) > alertPercent) {
        alerts.push({
          methodCode: rate.methodCode,
          countryCode: rate.countryCode,
          weightFromG: rate.weightFromG,
          previousCost,
          newCost: rate.cost.amount,
          changePercent: Math.round(changePercent * 10) / 10,
        });
      }
    }

    const oldRateIds = existing.flatMap((method) => method.rates.map((rate) => rate.id));
    if (oldRateIds.length > 0) await this.deleteShippingRates(oldRateIds, sharedContext);
    const syncedAt = new Date();
    await this.createShippingRates(
      table.rates.map((rate) => {
        const methodId = idByCode.get(rate.methodCode);
        if (!methodId) {
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            `A shipping rate names the unknown method ${rate.methodCode}`,
          );
        }
        return {
          shipping_method_id: methodId,
          country_code: rate.countryCode,
          weight_from_g: rate.weightFromG,
          weight_to_g: rate.weightToG,
          cost_amount: rate.cost.amount,
          currency_code: rate.cost.currencyCode,
          handling_days_min: rate.handlingDays.min,
          handling_days_max: rate.handlingDays.max,
          transit_days_min: rate.transitDays.min,
          transit_days_max: rate.transitDays.max,
          synced_at: syncedAt,
        };
      }),
      sharedContext,
    );
    return { methods: table.methods.length, rates: table.rates.length, alerts };
  }

  /**
   * Lock a supplier order until the transaction ends, then read it.
   *
   * @param id The supplier order.
   * @param sharedContext The running transaction.
   * @returns The locked supplier order.
   * @throws {MedusaError} If it does not exist.
   */
  private async lockOrder(id: string, sharedContext: Context): Promise<SupplierOrderRecord> {
    await sql(
      sharedContext,
      "select id from supplier_order where id = ? and deleted_at is null for update",
      [id],
    );
    return this.retrieveOrder(id, sharedContext);
  }

  /**
   * Read a supplier order.
   *
   * @param id The supplier order.
   * @param sharedContext The running transaction.
   * @returns The supplier order.
   * @throws {MedusaError} If it does not exist.
   */
  private async retrieveOrder(id: string, sharedContext: Context): Promise<SupplierOrderRecord> {
    return (await this.retrieveSupplierOrder(id, {}, sharedContext)) as SupplierOrderRecord;
  }
}
