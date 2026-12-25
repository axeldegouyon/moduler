import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import type { ShippingRateSpec, SupplierOrderSnapshot } from "@modulerjs/config";
import { SUPPLY_MODULE } from "..";
import * as models from "../models";
import type SupplyModuleService from "../service";

jest.setTimeout(60_000);

const rate = (amount: number, over: Partial<ShippingRateSpec> = {}): ShippingRateSpec => ({
  methodCode: "STANDARD",
  countryCode: "fr",
  weightFromG: 0,
  weightToG: 1000,
  cost: { amount, currencyCode: "eur" },
  handlingDays: { min: 1, max: 2 },
  transitDays: { min: 2, max: 4 },
  ...over,
});
const methods = [{ code: "STANDARD", name: "Standard" }];
const snapshot = (over: Partial<SupplierOrderSnapshot>): SupplierOrderSnapshot => ({
  supplierStatus: "raw",
  onHold: false,
  trackings: [],
  ...over,
});

moduleIntegrationTestRunner<SupplyModuleService>({
  moduleName: SUPPLY_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    let supplierId: string;
    let methodId: string;
    let productId: string;

    const place = (key = "order_1") =>
      service.createPendingOrder({
        orderId: "order_1",
        shippingMethodId: methodId,
        shippingCost: 4.5,
        currencyCode: "eur",
        estimate: { from: "2026-01-08", to: "2026-01-13" },
        idempotencyKey: key,
        lines: [
          {
            orderLineItemId: "item_1",
            supplierProductId: productId,
            quantity: 2,
            unitCost: 3.2,
            currencyCode: "eur",
          },
        ],
      });

    beforeEach(async () => {
      const supplier = await service.createSuppliers({
        name: "Sample supplier",
        adapter_key: "sandbox",
        ship_from_country: "fr",
      });
      supplierId = supplier.id;
      await service.replaceShippingRates(supplierId, { methods, rates: [rate(4.5)] }, 10);
      const [method] = await service.listSupplierShippingMethods({ supplier_id: supplierId });
      methodId = method.id;
      const product = await service.createSupplierProducts({
        supplier_id: supplierId,
        variant_id: "variant_1",
        supplier_sku: "SKU-1",
        unit_cost: 3.2,
        currency_code: "eur",
      });
      productId = product.id;
    });

    describe("supplier order creation", () => {
      it("creates one order when the same payment is handled several times at once", async () => {
        const orders = await Promise.all([place(), place(), place()]);
        expect(new Set(orders.map((order) => order.id)).size).toBe(1);
        expect(await service.listSupplierOrders({ order_id: "order_1" })).toHaveLength(1);
        expect(await service.listSupplierOrderLines({})).toHaveLength(1);
      });
    });

    describe("hand-off", () => {
      it("starts at RECEIVED once submitted, and refuses a second submission", async () => {
        const order = await place();
        const submitted = await service.markSubmitted(order.id, "REF-1", { source: "callback" });
        expect(submitted).toMatchObject({ handoff_status: "SUBMITTED", stage: "RECEIVED" });
        await expect(
          service.markSubmitted(order.id, "REF-2", { source: "callback" }),
        ).rejects.toThrow("cannot go from SUBMITTED to SUBMITTED");
      });

      it("goes to the manual queue on the third failure", async () => {
        const { id } = await place();
        const fail = () =>
          service.recordHandoffFailure(id, { message: "supplier timeout", retryable: true }, 3);
        expect([await fail(), await fail(), await fail()]).toEqual([
          "PENDING",
          "PENDING",
          "IN_MANUAL_QUEUE",
        ]);
      });

      it("goes to the manual queue at once when retrying cannot help", async () => {
        const { id } = await place();
        expect(
          await service.recordHandoffFailure(id, { message: "unknown SKU", retryable: false }, 3),
        ).toBe("IN_MANUAL_QUEUE");
      });

      it("records the operator who placed the order by hand", async () => {
        const { id } = await place();
        await service.recordHandoffFailure(id, { message: "down", retryable: false }, 3);
        await service.markSubmitted(id, "REF-9", { source: "operator", operatorId: "user_1" });
        const [event] = await service.listOrderStageEvents({ supplier_order_id: id });
        expect(event).toMatchObject({ source: "operator", recorded_by: "user_1" });
      });
    });

    describe("snapshots", () => {
      it("applies a repeated snapshot once, even concurrently", async () => {
        const { id } = await place();
        await service.markSubmitted(id, "REF-1", { source: "callback" });
        const shipped = snapshot({
          stage: "SHIPPED",
          trackings: [{ carrier: "carrier", trackingNumber: "TRACK-1" }],
        });
        const outcomes = await Promise.all(
          [1, 2, 3].map(() =>
            service.applyOrderSnapshot({
              supplierOrderId: id,
              snapshot: shipped,
              source: "callback",
            }),
          ),
        );
        expect(outcomes.filter((outcome) => outcome.stage === "SHIPPED")).toHaveLength(1);
        expect(await service.listShipments({ supplier_order_id: id })).toHaveLength(1);
        expect(await service.listOrderStageEvents({ supplier_order_id: id })).toHaveLength(2);
      });

      it("ignores a stage that would move backwards", async () => {
        const { id } = await place();
        await service.markSubmitted(id, "REF-1", { source: "callback" });
        const apply = (stage: "SHIPPED" | "PREPARING") =>
          service.applyOrderSnapshot({
            supplierOrderId: id,
            snapshot: snapshot({ stage }),
            source: "poll",
          });
        await apply("SHIPPED");
        expect((await apply("PREPARING")).stage).toBeNull();
        expect((await service.retrieveSupplierOrder(id)).stage).toBe("SHIPPED");
      });

      it("keeps the stage during a hold and clears the reason when it ends", async () => {
        const { id } = await place();
        await service.markSubmitted(id, "REF-1", { source: "callback" });
        const held = await service.applyOrderSnapshot({
          supplierOrderId: id,
          snapshot: snapshot({ onHold: true, holdReason: "customs" }),
          source: "poll",
        });
        expect(held.holdStarted).toBe(true);
        expect(await service.retrieveSupplierOrder(id)).toMatchObject({
          stage: "RECEIVED",
          on_hold: true,
          hold_reason: "customs",
        });
        await service.applyOrderSnapshot({
          supplierOrderId: id,
          snapshot: snapshot({ stage: "PREPARING" }),
          source: "poll",
        });
        expect(await service.retrieveSupplierOrder(id)).toMatchObject({
          stage: "PREPARING",
          on_hold: false,
          hold_reason: null,
        });
      });

      it("refuses to cancel a shipped order", async () => {
        const { id } = await place();
        await service.markSubmitted(id, "REF-1", { source: "callback" });
        await service.applyOrderSnapshot({
          supplierOrderId: id,
          snapshot: snapshot({ stage: "SHIPPED" }),
          source: "poll",
        });
        await expect(service.cancelSupplierOrder(id, { source: "operator" })).rejects.toThrow(
          "open a return",
        );
      });
    });

    describe("shipping rates", () => {
      it("replaces the table and alerts only above the threshold", async () => {
        const small = await service.replaceShippingRates(
          supplierId,
          { methods, rates: [rate(4.9)] },
          10,
        );
        expect(small.alerts).toEqual([]);
        const large = await service.replaceShippingRates(
          supplierId,
          { methods, rates: [rate(9.8)] },
          10,
        );
        expect(large.alerts).toMatchObject([{ previousCost: 4.9, newCost: 9.8 }]);
        expect(await service.listShippingRates({})).toHaveLength(1);
      });

      it("keeps the previous rates when the new table is empty or invalid", async () => {
        await expect(
          service.replaceShippingRates(supplierId, { methods, rates: [] }, 10),
        ).rejects.toThrow("previous rates are kept");
        await expect(
          service.replaceShippingRates(
            supplierId,
            { methods, rates: [rate(1, { methodCode: "UNKNOWN" })] },
            10,
          ),
        ).rejects.toThrow("unknown method");
        const [kept] = await service.listShippingRates({});
        expect(Number(kept.cost_amount)).toBe(4.5);
      });
    });
  },
});
