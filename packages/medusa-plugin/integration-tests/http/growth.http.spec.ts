import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { randomUUID } from "node:crypto";
import catalog from "../app/catalog.json";
import { adminHeaders, APP, getRuntime, seedStore, Shopper, TEST_ENV } from "./helpers";

const HOUR = 3_600_000;
const later = (hours: number) => new Date(Date.now() + hours * HOUR);

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: TEST_ENV,
  testSuite: ({ api, getContainer }) => {
    let shopper: Shopper;
    let runtime: Awaited<ReturnType<typeof getRuntime>>;
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      shopper = new Shopper(api, publishableKey);
      runtime = await getRuntime(getContainer());
    });
    const emitted = async (name: string) =>
      (await runtime.eventStore.listEventOutboxes({ name }, { order: { created_at: "ASC" } })).map(
        (event) => event.properties as Record<string, unknown>,
      );
    const sandbox = () =>
      (
        globalThis as unknown as {
          sandbox: import("@modulerjs/supplier-testkit").SandboxSupplierAdapter;
        }
      ).sandbox;

    it("reminds an abandoned cart three times, then gives up", async () => {
      const { config } = await adminHeaders(getContainer());
      await api.post(
        "/admin/promotions",
        {
          code: "COMEBACK",
          type: "standard",
          status: "active",
          application_method: {
            type: "percentage",
            target_type: "items",
            allocation: "across",
            value: 10,
            currency_code: "eur",
          },
        },
        config,
      );
      const subject = randomUUID();
      await shopper.post("/store/moduler/consent", {
        subject_id: subject,
        policy_version: "1",
        purposes: { ANALYTICS: true, MARKETING: true },
      });
      await shopper.cart([{ sku: "MUG", quantity: 1 }], {
        metadata: { moduler_subject_id: subject },
      });
      const { scheduler } = runtime;
      await scheduler.abandonedCarts(later(0.5));
      expect(await emitted("cart.abandoned")).toHaveLength(0);
      for (const hours of [1.1, 1.2, 25, 73, 74]) await scheduler.abandonedCarts(later(hours));
      const reminders = await emitted("cart.abandoned");
      expect(reminders.map((event) => event.step)).toEqual([1, 2, 3]);
      expect(reminders[0].coupon_code).toBeUndefined();
      expect(reminders[2].coupon_code).toMatch(/^COMEBACK-[0-9A-F]{10}$/);
      await scheduler.abandonedCarts(later(7 * 24 + 1));
      expect(await emitted("cart.lost")).toHaveLength(1);
    });

    it("stops the reminders of a cart that was paid", async () => {
      await shopper.buy([{ sku: "MUG", quantity: 1 }]);
      await runtime.scheduler.abandonedCarts(later(25));
      expect(await emitted("cart.abandoned")).toHaveLength(0);
    });

    it("follows a delivery, then an inactive customer", async () => {
      const order = await shopper.buy([{ sku: "MUG", quantity: 1 }]);
      await runtime.lifecycle.captureAndRoute(order.id);
      const [{ supplier_ref }] = await runtime.supply.listSupplierOrders({ order_id: order.id });
      sandbox().setStatus(supplier_ref!, "delivered");
      await runtime.status.onSupplierUpdate((await runtime.suppliers.active()).id, supplier_ref!);
      await runtime.scheduler.afterDelivery(later(13 * 24));
      expect(await emitted("review.requested")).toHaveLength(0);
      await runtime.scheduler.afterDelivery(later(14 * 24 + 1));
      await runtime.scheduler.afterDelivery(later(14 * 24 + 2));
      expect(await emitted("review.requested")).toHaveLength(1);
      await runtime.scheduler.afterDelivery(later(30 * 24 + 1));
      expect(await emitted("order.cross_sell_due")).toHaveLength(1);
      await runtime.scheduler.inactiveCustomers(later(30 * 24 + 1));
      await runtime.scheduler.inactiveCustomers(later(37 * 24 + 1));
      expect((await emitted("customer.inactive")).map((event) => event.step)).toEqual([1, 2]);
    });

    it("follows up a view only for a known visitor who agreed", async () => {
      const [known, unknown, refused] = [randomUUID(), randomUUID(), randomUUID()];
      for (const [subject, agrees] of [
        [known, true],
        [unknown, true],
        [refused, false],
      ] as const) {
        await shopper.post("/store/moduler/consent", {
          subject_id: subject,
          policy_version: "1",
          purposes: { ANALYTICS: true, MARKETING: agrees },
        });
        for (let view = 0; view < 2; view++) {
          await shopper.post("/store/moduler/events", {
            event_id: randomUUID(),
            name: "product.viewed",
            subject_id: subject,
            properties: { product_id: "prod_1" },
          });
        }
      }
      for (const [subject, email] of [
        [known, "known@example.com"],
        [refused, "refused@example.com"],
      ]) {
        await shopper.post("/store/moduler/contacts", {
          email,
          locale: "en",
          subject_id: subject,
          opt_in: false,
          source: "newsletter",
          policy_version: "1",
        });
      }
      await runtime.scheduler.abandonedBrowsing(later(23));
      await runtime.scheduler.abandonedBrowsing(later(25));
      await runtime.scheduler.abandonedBrowsing(later(26));
      const events = await runtime.eventStore.listEventOutboxes({
        name: "product.browse_abandoned",
      });
      expect(events.map((event) => event.subject_id)).toEqual([known]);
    });

    it("copies the supplier's stock and warns about a cost that breaks the margin", async () => {
      const { config } = await adminHeaders(getContainer());
      const raise = jest.spyOn(runtime.alerts, "raise").mockResolvedValue();
      const mug = await shopper.variantId("MUG");
      const sync = async (stock: number, amount: number) => {
        jest.spyOn(sandbox(), "fetchCatalog").mockResolvedValue([
          { supplierSku: "S-MUG", unitCost: { amount, currencyCode: "eur" }, stock },
          { supplierSku: "S-BOWL", unitCost: { amount: 6, currencyCode: "eur" }, stock: 20 },
        ]);
        await runtime.catalogSync.run();
      };
      await sync(0, 4);
      expect(raise).not.toHaveBeenCalled();
      const { data } = await shopper.get(
        "/store/products?handle=sample-mug&fields=*variants,+variants.inventory_quantity",
      );
      expect(data.products[0].variants[0].inventory_quantity).toBe(0);
      const cart = await shopper.post("/store/carts", {
        items: [{ variant_id: mug, quantity: 1 }],
      });
      expect(cart.status).toBe(400);

      await sync(10, 15);
      expect(raise).toHaveBeenCalledTimes(1);
      const [name, values] = raise.mock.calls[0];
      const { products: description } = values as { products: string };
      expect(name).toBe("lowMargin");
      expect(description).toContain("MUG");
      expect(description).toContain("SET");
      expect(description).not.toContain("BOWL");
      const prices = await api.get(`/admin/products?fields=*variants.prices`, config);
      expect(JSON.stringify(prices.data)).toContain('"amount":20');
      jest.restoreAllMocks();
    });

    it("computes the margin of a product and of a day", async () => {
      const variants = await runtime.economics.listVariants();
      const mug = variants.find((entry) => entry.sku === "MUG")!;
      const set = variants.find((entry) => entry.sku === "SET")!;
      expect(mug.price).toBe(16.67);
      expect(set.cogs - 2 * 4 - 6).toBeGreaterThan(0);
      expect(mug.breakEvenRoas).toBeCloseTo(mug.price / mug.contributionMargin, 1);

      const order = await shopper.buy([{ sku: "MUG", quantity: 1 }]);
      await runtime.lifecycle.captureAndRoute(order.id);
      const today = new Date().toISOString().slice(0, 10);
      await runtime.reporting.importAdSpend(
        [{ day: today, channel: "meta", amount: 5, currency_code: "eur" }],
        "manual",
      );
      await runtime.reporting.saveNote(today, "New advert", "user_1");
      const [day] = await runtime.economics.listDays(today, today);
      expect(day).toMatchObject({
        orders: 1,
        cogs: 4,
        refunds: 0,
        totalAdSpend: 5,
        note: { cause: "New advert", updatedBy: "user_1" },
      });
      expect(day.revenue).toBeCloseTo(order.total / 1.2, 1);
      await runtime.changes.cancelBeforeDispatch(order.id, "user_1");
      const [cancelled] = await runtime.economics.listDays(today, today);
      expect(cancelled.cogs).toBe(0);
      expect(cancelled.refunds).toBeCloseTo(cancelled.revenue, 1);
    });

    it("shows the lowest price of the 30 days before a sale", async () => {
      const { config } = await adminHeaders(getContainer());
      const variantId = await shopper.variantId("MUG");
      const day = (days: number) => new Date(Date.now() - days * 24 * HOUR);
      await runtime.priceHistory.record(day(3));
      await runtime.productInfo.recordPrices(day(2).toISOString().slice(0, 10), [
        { variantId, currencyCode: "eur", amount: 17, onSale: false },
      ]);
      const list = await api.post(
        "/admin/price-lists",
        {
          title: "Sale",
          description: "Sale",
          type: "sale",
          status: "active",
          prices: [{ variant_id: variantId, currency_code: "eur", amount: 15 }],
        },
        config,
      );
      expect(list.status).toBe(200);
      await runtime.priceHistory.record();
      const { data } = await shopper.get("/store/products?handle=sample-mug&fields=id");
      const info = await shopper.get(`/store/moduler/products/${data.products[0].id}?locale=en`);
      expect(info.data.lowest_prior_prices).toEqual({ [variantId]: 17 });
    });
  },
});
