import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { SandboxSupplierAdapter } from "@modulerjs/supplier-testkit";
import { SUPPLY_MODULE } from "../../../modules/supply";
import * as models from "../../../modules/supply/models";
import type SupplyModuleService from "../../../modules/supply/service";
import { SupplierGatewayRegistry } from "../gateway-registry";
import { OrderRouting } from "../order-routing";
import { OrderStatusSync } from "../order-status-sync";
import type { PaidOrder } from "../paid-order";
import { ShippingQuoteService } from "../shipping-quotes";
import { SupplierSync } from "../supplier-sync";

jest.setTimeout(60_000);

const shipping = {
  price: { type: "markup" as const, percent: 0, fixed: 1 },
  freeOver: { eur: 100 },
  packagingAllowanceG: 100,
  rateChangeAlertPercent: 10,
};
const supplier = {
  adapterKey: "sandbox",
  name: "Sandbox",
  shipFromCountry: "fr",
  credentialsEnv: [],
  settings: {},
  handoffAttempts: 3,
  alertAfterHours: 12,
};
const paidOrder: PaidOrder = {
  id: "order_1",
  number: 1001,
  currencyCode: "eur",
  subjectId: "b4a7f0f2-8c06-4f0b-8d0f-0f5a1f7f6f10",
  customerId: null,
  shippingMethodCode: "STANDARD",
  productIds: ["prod_1"],
  itemsTotal: 40,
  weightG: 300,
  recipient: {
    firstName: "Sample",
    lastName: "Customer",
    address1: "1 Secret Street",
    postalCode: "75001",
    city: "Paris",
    countryCode: "fr",
  },
  items: [
    { lineItemId: "item_1", variantId: "variant_1", quantity: 1 },
    { lineItemId: "item_2", variantId: "variant_1", quantity: 2 },
  ],
};

moduleIntegrationTestRunner<SupplyModuleService>({
  moduleName: SUPPLY_MODULE,
  resolve: `${__dirname}/../../../modules/supply`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    let sandbox: SandboxSupplierAdapter;
    let now: Date;
    const published: { name: string; properties: Record<string, unknown> }[] = [];
    const alerts: { name: string; values?: Record<string, unknown> }[] = [];
    const onStage = jest.fn(async (..._args: unknown[]) => undefined);

    const build = (adapterKey = "sandbox") => {
      const gateways = new SupplierGatewayRegistry({ sandbox: () => sandbox }, {} as never);
      const quotes = new ShippingQuoteService(service, shipping);
      const shared = {
        supply: service,
        gateways,
        orders: { read: async (id: string) => (id === paidOrder.id ? paidOrder : null) },
        events: {
          publish: async (event: unknown) => {
            published.push(event as (typeof published)[number]);
            return { eventId: "e", created: true };
          },
        },
        lock: { run: (_id: string, change: () => Promise<unknown>) => change() },
        settings: { ...supplier, adapterKey },
        alerts: {
          raise: async (name: string, values?: Record<string, unknown>) =>
            void alerts.push({ name, values }),
        },
        adapterKey,
      };
      return {
        quotes,
        sync: new SupplierSync(service, gateways, shared.alerts, { supplier, shipping }),
        routing: new OrderRouting({ ...shared, quotes } as never),
        status: new OrderStatusSync({ ...shared, onStage } as never),
      };
    };
    const after = (minutes: number) => (now = new Date(now.getTime() + minutes * 60_000));

    beforeEach(async () => {
      published.length = 0;
      alerts.length = 0;
      onStage.mockClear();
      now = new Date();
      sandbox = new SandboxSupplierAdapter({
        callbackSecret: "secret",
        catalog: [{ supplierSku: "SKU-1", unitCost: { amount: 5, currencyCode: "eur" }, stock: 9 }],
        now: () => now,
      });
      const { sync } = build();
      const supplierId = await sync.ensureSupplier();
      await service.createSupplierProducts({
        supplier_id: supplierId,
        variant_id: "variant_1",
        supplier_sku: "SKU-1",
        unit_cost: 4,
        currency_code: "eur",
      });
      await sync.syncRates();
    });

    describe("quotes", () => {
      const parcel = { countryCode: "fr", currencyCode: "eur", weightG: 300, total: 40 };

      it("prices each method from the local rates, with the packaging weight", async () => {
        const { quotes } = build();
        sandbox.failNext(100);
        const light = await quotes.availableMethods(parcel);
        expect(light.map((quote) => [quote.methodCode, quote.price])).toEqual([
          ["STANDARD", 4.9],
          ["EXPRESS", 8.9],
        ]);
        const heavier = await quotes.quote({ ...parcel, weightG: 450 }, "STANDARD");
        expect(heavier?.price).toBe(6.9);
      });

      it("is free from the threshold, and empty where no rate applies", async () => {
        const { quotes } = build();
        expect((await quotes.quote({ ...parcel, total: 100 }, "EXPRESS"))?.price).toBe(0);
        expect(await quotes.availableMethods({ ...parcel, countryCode: "us" })).toEqual([]);
        expect(await quotes.availableMethods({ ...parcel, weightG: 50_000 })).toEqual([]);
      });
    });

    it("averages the cheapest cost of each country, for many weights at once", async () => {
      const { quotes } = build();
      const costOf = await quotes.averageCosts(["fr", "us"], "eur");
      const parcel = { countryCode: "fr", currencyCode: "eur", total: 0 };
      for (const weightG of [300, 450]) {
        const offered = await quotes.availableMethods({ ...parcel, weightG });
        expect(costOf(weightG)).toBe(Math.min(...offered.map((quote) => quote.cost)));
      }
      expect(costOf(50_000)).toBe(0);
    });

    describe("routing", () => {
      it("sends a paid order once, with one line per supplier SKU", async () => {
        const { routing } = build();
        const place = jest.spyOn(sandbox, "placeOrder");
        const first = await routing.route("order_1");
        const again = await routing.route("order_1");
        expect(again.id).toBe(first.id);
        expect(first).toMatchObject({ handoff_status: "SUBMITTED", stage: "RECEIVED" });
        expect(sandbox.orderCount).toBe(1);
        expect(place.mock.calls[0][0].lines).toEqual([{ supplierSku: "SKU-1", quantity: 3 }]);
        expect(published).toHaveLength(1);
      });

      it("falls back to the queue after three failures, and alerts once", async () => {
        const { routing } = build();
        sandbox.failNext(3);
        await routing.route("order_1");
        await routing.retryPending();
        await routing.retryPending();
        const [order] = await service.listSupplierOrders({ order_id: "order_1" });
        expect(order).toMatchObject({ handoff_status: "IN_MANUAL_QUEUE", attempts: 3 });
        expect(alerts).toHaveLength(1);
        expect(alerts[0]).toEqual({ name: "orderByHand", values: { number: 1001 } });
        await routing.markPlacedByHand(order.id, "PORTAL-1", "user_1");
        expect(await service.retrieveSupplierOrder(order.id)).toMatchObject({
          handoff_status: "SUBMITTED",
          supplier_ref: "PORTAL-1",
        });
      });

      it("tries the other orders when one cannot be read", async () => {
        const { routing } = build();
        sandbox.failNext(1);
        const order = await routing.route("order_1");
        const { shipping_method_id } = order;
        await service.createSupplierOrders({
          order_id: "order_0",
          shipping_method_id,
          shipping_cost: 1,
          currency_code: "eur",
          estimated_delivery_from: "2026-01-01",
          estimated_delivery_to: "2026-01-02",
          idempotency_key: "order:order_0",
        } as never);
        await expect(routing.retryPending()).rejects.toThrow("order_0");
        expect((await service.retrieveSupplierOrder(order.id)).handoff_status).toBe("SUBMITTED");
      });

      it("alerts on a waiting order even after skipped runs, then once a day", async () => {
        const { routing } = build();
        sandbox.failNext(3);
        const order = await routing.route("order_1");
        const hoursLater = (hours: number) =>
          new Date(new Date(order.created_at).getTime() + hours * 3_600_000);
        await routing.alertStuck(hoursLater(11));
        expect(alerts).toHaveLength(0);
        for (const hours of [40, 41, 63]) await routing.alertStuck(hoursLater(hours));
        expect(alerts).toHaveLength(1);
        await routing.alertStuck(hoursLater(64));
        expect(alerts).toHaveLength(2);
        await routing.retryPending();
        await routing.retryPending();
        await routing.markPlacedByHand(order.id, "PORTAL-1", "user_1");
        alerts.length = 0;
        await routing.alertStuck(hoursLater(200));
        expect(alerts).toHaveLength(0);
      });

      it("never stores the address of a request in an error", async () => {
        const { routing } = build();
        jest.spyOn(sandbox, "placeOrder").mockRejectedValue(new Error("bad: 1 Secret Street"));
        const order = await routing.route("order_1");
        expect(order.last_error).toBe("Unexpected Error");
      });
    });

    describe("status", () => {
      it("follows the supplier to delivery, publishing each step once", async () => {
        const { routing, status } = build();
        const { supplier_ref } = await routing.route("order_1");
        for (const minutes of [3, 0, 3, 5, 5]) {
          after(minutes);
          await status.pollOpenOrders();
        }
        const steps = published.map(({ name, properties }) => properties.stage ?? name);
        expect(steps).toEqual([
          "RECEIVED",
          "PREPARING",
          "SHIPPED",
          "order.shipped",
          "DELIVERED",
          "order.delivered",
        ]);
        expect(published.at(-1)?.properties.product_ids).toEqual(["prod_1"]);
        expect(onStage.mock.calls.map(([, stage]) => stage)).toEqual([
          "PREPARING",
          "SHIPPED",
          "DELIVERED",
        ]);
        expect(await service.listShipments({})).toMatchObject([
          { tracking_number: `T-${supplier_ref}` },
        ]);
      });

      it("announces a stage again when saving it was interrupted", async () => {
        const { routing, status } = build();
        await routing.route("order_1");
        onStage.mockRejectedValueOnce(new Error("interrupted"));
        after(3);
        expect(await status.pollOpenOrders()).toEqual({ polled: 1, failed: 1 });
        expect(alerts).toHaveLength(1);
        expect((await service.listSupplierOrders({}))[0].stage).toBe("RECEIVED");
        expect(await status.pollOpenOrders()).toEqual({ polled: 1, failed: 0 });
        const steps = published.filter(({ properties }) => properties.stage === "PREPARING");
        expect(steps).toHaveLength(2);
        expect(
          new Set(steps.map((event) => (event as never as { eventId: string }).eventId)).size,
        ).toBe(1);
      });

      it("alerts once on a hold, and ignores an unknown reference", async () => {
        const { routing, status } = build();
        const { supplier_ref } = await routing.route("order_1");
        sandbox.setStatus(supplier_ref!, "address_check");
        await status.onSupplierUpdate(supplier_ref!);
        await status.onSupplierUpdate(supplier_ref!);
        expect(alerts).toHaveLength(1);
        expect(await status.onSupplierUpdate("unknown")).toBe(false);
      });

      it("keeps polling the other orders when one cannot be read", async () => {
        const { routing, status } = build();
        await routing.route("order_1");
        sandbox.failNext(1);
        expect(await status.pollOpenOrders()).toEqual({ polled: 1, failed: 1 });
      });
    });

    describe("catalog", () => {
      it("copies cost and stock, and marks an unlisted product out of stock", async () => {
        const { sync } = build();
        expect(await sync.syncCatalog()).toEqual([
          { variantId: "variant_1", previousCost: 4, cost: 5, stock: 9 },
        ]);
        jest.spyOn(sandbox, "fetchCatalog").mockResolvedValue([]);
        expect((await sync.syncCatalog())[0]).toMatchObject({ cost: 5, stock: 0 });
      });
    });
  },
});
