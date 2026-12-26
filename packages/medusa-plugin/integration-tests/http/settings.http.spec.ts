import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import type { SandboxSupplierAdapter } from "@modulerjs/supplier-testkit";
import { Modules } from "@medusajs/framework/utils";
import catalog from "../app/catalog.json";
import { adminHeaders, APP, getRuntime, seedStore, Shopper, TEST_ENV } from "./helpers";

const sandboxes = globalThis as unknown as {
  sandbox: SandboxSupplierAdapter;
  secondSandbox: SandboxSupplierAdapter;
};

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: TEST_ENV,
  testSuite: ({ api, getContainer }) => {
    let shopper: Shopper;
    let config: Awaited<ReturnType<typeof adminHeaders>>["config"];
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      shopper = new Shopper(api, publishableKey);
      ({ config } = await adminHeaders(getContainer()));
    });
    afterEach(() => {
      delete process.env.SECOND_SUPPLIER_KEY;
    });
    const get = (path: string) => api.get(`/admin/moduler/${path}`, config);
    const post = (path: string, body: object = {}) =>
      api.post(`/admin/moduler/${path}`, body, config);
    const change = (values: object) => post("settings", { values });

    it("shows a change in the admin and in the store, and gives the default back", async () => {
      const setting = async (key: string) =>
        (await get("settings")).data.settings.find((entry: { key: string }) => entry.key === key);
      expect(await setting("returns.windowDays")).toMatchObject({
        value: 14,
        default: 14,
        type: "number",
        locked: null,
      });
      const values = { "returns.windowDays": 30, "identity.name": "Renamed Store" };
      const saved = await change(values);
      expect(saved.status).toBe(204);
      const visible = async () => (await shopper.get("/store/moduler/settings")).data;
      expect(await visible()).toMatchObject({
        returns: { windowDays: 30 },
        identity: { name: "Renamed Store" },
        shipping: { freeOver: { eur: 100 } },
      });
      expect(JSON.stringify(await visible())).not.toMatch(/economics|markup|COMEBACK/);
      const [store] = await getContainer().resolve(Modules.STORE).listStores();
      expect(store.name).toBe("Renamed Store");
      await change({ "returns.windowDays": null });
      expect((await visible()).returns.windowDays).toBe(14);
    });

    it("refuses a wrong value, and saves nothing", async () => {
      const refused = await change({ "identity.name": "Not saved", "returns.windowDays": 3 });
      expect(refused.status).toBe(400);
      expect(refused.data.message).toContain("returns.windowDays");
      const { data } = await shopper.get("/store/moduler/settings");
      expect(data.identity.name).toBe("Sample Store");
      expect((await change({})).status).toBe(400);
      expect((await change({ "security.requestsPerMinute": 1 })).status).toBe(400);
    });

    it("prices the next cart with the new shipping settings", async () => {
      const cart = await shopper.cart([{ sku: "MUG", quantity: 1 }]);
      const priceOf = async () =>
        (await shopper.get(`/store/moduler/carts/${cart.id}/shipping`)).data.options[0].price;
      const before = await priceOf();
      await change({ "shipping.price": { type: "flat", amount: before + 2 } });
      expect(await priceOf()).toBe(before + 2);
      await shopper.ship(cart.id);
      const order = (await shopper.pay(cart.id)).data.order;
      expect(order.total).toBe(20 + before + 2);
    });

    it("shows and accepts no review once they are turned off", async () => {
      const { supply, lifecycle, reviews } = await getRuntime(getContainer());
      const order = await shopper.buy([{ sku: "MUG", quantity: 1 }]);
      await lifecycle.captureAndRoute(order.id);
      const [{ order_id }] = await supply.listSupplierOrders({ order_id: order.id });
      const token = (await reviews.issueInvite(order_id, 30))!;
      const lookup = async () =>
        (await shopper.post("/store/moduler/reviews/lookup", { token })).status;
      expect(await lookup()).toBe(200);
      await change({ "flags.reviews": false });
      expect(await lookup()).toBe(404);
      const review = { line_id: "line_1", rating: 5, body: "Good", display_name: "Ana" };
      const body = { token, locale: "en", reviews: [{ ...review, publish_consent: true }] };
      expect((await shopper.post("/store/moduler/reviews", body)).status).toBe(400);
    });

    it("credits no affiliate once they are turned off, and keeps what is due", async () => {
      const { affiliates } = await getRuntime(getContainer());
      const affiliate = await affiliates.createAffiliates({
        handle: "creator",
        display_name: "Sample Creator",
        contact_email: "creator@example.com",
        commission_rate: 0.1,
      } as never);
      const buy = async () => {
        const cart = await shopper.cart([{ sku: "MUG", quantity: 1 }]);
        await affiliates.attributeCart(cart.id, (affiliate as { id: string }).id, "LINK");
        await shopper.ship(cart.id);
        await shopper.pay(cart.id);
        return (await affiliates.listCommissionEntries({})).length;
      };
      expect(await buy()).toBe(1);
      await change({ "flags.affiliates": false });
      expect(await buy()).toBe(1);
      expect((await shopper.get("/store/moduler/affiliates/creator")).data.affiliate).toBeNull();
    });

    it("changes the supplier once the new one can deliver, and keeps the sent orders", async () => {
      const { supply, lifecycle, status } = await getRuntime(getContainer());
      const buy = async () => {
        const order = await shopper.buy([{ sku: "MUG", quantity: 1 }]);
        await lifecycle.captureAndRoute(order.id);
        return (await supply.listSupplierOrders({ order_id: order.id }))[0];
      };
      const old = await buy();
      const { supplier } = (
        await post("suppliers", { name: "Second", adapter_key: "second", ship_from_country: "de" })
      ).data;
      expect(supplier.is_active).toBe(false);
      const activate = () => post(`suppliers/${supplier.id}/activate`);
      const noKey = await activate();
      expect([noKey.status, noKey.data.message]).toEqual([
        400,
        expect.stringContaining("SECOND_SUPPLIER_KEY"),
      ]);
      expect(JSON.stringify((await get("suppliers")).data)).toContain("SECOND_SUPPLIER_KEY");

      process.env.SECOND_SUPPLIER_KEY = "never-shown";
      expect(JSON.stringify((await get("suppliers")).data)).not.toContain("never-shown");
      expect((await activate()).data.message).toContain("S-MUG");
      const mapped = await post("supplier/products", {
        supplier_id: supplier.id,
        csv: "sku,supplier_sku,unit_cost,currency_code,stock\nMUG,2-MUG,5,eur,7\nBOWL,2-BOWL,7,eur,8",
      });
      expect(mapped.data).toEqual({ products: 2 });
      expect((await activate()).status).toBe(204);

      const next = await buy();
      expect(next.handoff_status).toBe("SUBMITTED");
      expect(sandboxes.secondSandbox.orderCount).toBe(1);
      expect((await get("supplier")).data.supplier.name).toBe("Second");
      const { data } = await shopper.get(
        "/store/products?handle=sample-mug&fields=*variants,+variants.inventory_quantity",
      );
      expect(data.products[0].variants[0].inventory_quantity).toBeLessThanOrEqual(7);

      for (const [sandbox, order] of [
        [sandboxes.sandbox, old],
        [sandboxes.secondSandbox, next],
      ] as const) {
        sandbox.setStatus(order.supplier_ref!, "packing");
        const { rawBody, headers } = sandbox.signCallback(order.supplier_ref!, "same-event-id");
        const answer = await api.post("/hooks/moduler/supplier", rawBody, {
          headers: { ...headers, "content-type": "application/json" },
          validateStatus: () => true,
        });
        expect(answer.status).toBe(200);
        expect((await supply.retrieveSupplierOrder(order.id)).stage).toBe("PREPARING");
      }
      expect((await status.pollOpenOrders()).failed).toBe(0);
    });
  },
});
