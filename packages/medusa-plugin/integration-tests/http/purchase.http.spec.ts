import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import catalog from "../app/catalog.json";
import { APP, eventually, getRuntime, seedStore, Shopper, TEST_ENV } from "./helpers";

jest.setTimeout(45_000);

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: TEST_ENV,
  testSuite: ({ api, getContainer }) => {
    let shopper: Shopper;
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      shopper = new Shopper(api, publishableKey);
    });

    it("imports the same catalog twice without a change", async () => {
      // Medusa writes the price rows again at each update, so their ids are left out.
      const volatile = new Set(["updated_at", "created_at", "id"]);
      const read = async () => {
        const { data } = await shopper.get(
          "/store/products?fields=handle,title,*variants,*variants.prices,*categories&order=handle",
        );
        const ids = data.products.map((product: { id: string }) => product.id);
        const products = JSON.stringify(data.products, (key, value) =>
          volatile.has(key) ? undefined : value,
        );
        return { ids, products: JSON.parse(products) };
      };
      const before = await read();
      const report = await seedStore(getContainer(), catalog);
      expect(report).toMatchObject({ created: 0, updated: 3 });
      expect(await read()).toEqual(before);
    });

    it("shows the catalog in the customer's language, and keeps it on the order", async () => {
      const titleOf = async (locale: string) => {
        const { data } = await shopper.get(
          `/store/products?handle=sample-mug&fields=title,metadata,*variants&locale=${locale}`,
        );
        const [{ title, variants, metadata }] = data.products;
        return { title, variant: variants[0].title, more: metadata.attribute_translations };
      };
      const more = { fr: { materials: ["grès"] } };
      expect(await titleOf("en")).toEqual({ title: "Sample mug", variant: "Mug", more });
      expect(await titleOf("fr")).toEqual({ title: "Tasse d'exemple", variant: "Tasse", more });
      const { data } = await shopper.get("/store/product-categories?handle=cups&locale=fr");
      expect(data.product_categories[0].name).toBe("Tasses");

      const cart = await shopper.cart([{ sku: "MUG", quantity: 1 }], { locale: "fr" });
      expect(cart.items[0].product_title).toBe("Tasse d'exemple");
    });

    it("hides a product that is not published", async () => {
      const { data } = await shopper.get("/store/products?handle=sample-mug&fields=id");
      const url = `/store/moduler/products/${data.products[0].id}`;
      expect((await shopper.get(url)).status).toBe(200);
      const { Modules } = await import("@medusajs/framework/utils");
      const products = getContainer().resolve(Modules.PRODUCT);
      await products.updateProducts(data.products[0].id, { status: "draft" });
      expect((await shopper.get(url)).status).toBe(404);
    });

    it("applies VAT per country, tiers, and shipping from the supplier's rates", async () => {
      const cart = await shopper.cart([{ sku: "MUG", quantity: 3 }]);
      const shipped = await shopper.ship(cart.id);
      expect(shipped.data.cart).toMatchObject({ item_total: 48, shipping_total: 6.9, total: 54.9 });
      expect(shipped.data.cart.tax_total).toBeCloseTo(54.9 - 54.9 / 1.2, 2);
      const belgian = await shopper.cart([{ sku: "MUG", quantity: 1 }], { country: "be" });
      expect(belgian.tax_total).toBeCloseTo(20 - 20 / 1.21, 2);
      const large = await shopper.cart([{ sku: "BOWL", quantity: 4 }]);
      expect((await shopper.ship(large.id)).data.cart.shipping_total).toBe(0);
    });

    it("shows the tiers and the content of a bundle, and the ways to ship a cart", async () => {
      const read = async (handle: string) => {
        const { data } = await shopper.get(`/store/products?handle=${handle}&fields=id,*variants`);
        const [product] = data.products;
        const extra = await shopper.get(`/store/moduler/products/${product.id}?currency=eur`);
        return extra.data.offers[product.variants[0].id];
      };
      expect(await read("sample-mug")).toEqual({
        tiers: [
          { from: 2, amount: 18 },
          { from: 3, amount: 16 },
        ],
        components: [],
      });
      const { components } = await read("sample-set");
      expect(
        components.map((part: { title: string; quantity: number }) => [part.title, part.quantity]),
      ).toEqual(
        expect.arrayContaining([
          ["Sample mug", 2],
          ["Sample bowl", 1],
        ]),
      );
      const cart = await shopper.cart([{ sku: "MUG", quantity: 3 }]);
      const { data } = await shopper.get(`/store/moduler/carts/${cart.id}/shipping`);
      expect(data.options[0]).toMatchObject({ price: 6.9, currency_code: "eur" });
      expect(data.options[0].from <= data.options[0].to).toBe(true);
    });

    it("turns a paid cart into one order, one event and one supplier order", async () => {
      const { eventStore, supply } = getRuntime(getContainer());
      const cart = await shopper.cart([{ sku: "SET", quantity: 1 }]);
      await shopper.ship(cart.id);
      const paid = await shopper.pay(cart.id);
      const again = await shopper.post(`/store/carts/${cart.id}/complete`);
      expect(paid.data.order.id).toBeDefined();
      expect(again.data.order.id).toBe(paid.data.order.id);
      const placed = await shopper.get(`/store/moduler/carts/${cart.id}/order`);
      expect(placed.data.order).toMatchObject({
        id: paid.data.order.id,
        total: paid.data.order.total,
      });
      expect(placed.data.order.status_url).toContain("#token=");

      const supplierOrder = await eventually(async () => {
        const [order] = await supply.listSupplierOrders(
          { order_id: paid.data.order.id },
          { relations: ["lines"] },
        );
        return order?.handoff_status === "SUBMITTED" && order;
      });
      expect(supplierOrder.lines.map((line) => line.quantity).sort()).toEqual([1, 2]);
      expect(await eventStore.listEventOutboxes({ name: "order.placed" })).toMatchObject([
        { event_id: placed.data.order.event_id },
      ]);
    });

    it("follows the supplier until delivery", async () => {
      const { supply, status, orders, eventStore } = getRuntime(getContainer());
      const order = await shopper.buy([{ sku: "MUG", quantity: 1 }]);
      const { id, supplier_ref } = await eventually(async () => {
        const [found] = await supply.listSupplierOrders({ order_id: order.id });
        return found?.supplier_ref && found;
      });
      const sandbox = (
        globalThis as unknown as { sandbox: { setStatus: (...a: string[]) => void } }
      ).sandbox;
      sandbox.setStatus(supplier_ref!, "delivered");
      await status.onSupplierUpdate(supplier_ref!);
      expect((await supply.retrieveSupplierOrder(id)).stage).toBe("DELIVERED");
      expect((await orders.read(order.id))!.payments[0].captured).toBe(true);
      const names = (await eventStore.listEventOutboxes({})).map((event) => event.name);
      expect(names).toEqual(expect.arrayContaining(["order.placed", "order.delivered"]));
      const admin = await getContainer()
        .resolve("query")
        .graph({
          entity: "order",
          fields: ["fulfillment_status", "fulfillments.delivered_at"],
          filters: { id: order.id },
        });
      expect(admin.data[0].fulfillments![0]!.delivered_at).toBeTruthy();
    });
  },
});
