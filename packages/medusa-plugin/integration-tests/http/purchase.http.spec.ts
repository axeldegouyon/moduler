import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import catalog from "../app/catalog.json";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  APP,
  eventually,
  getRuntime,
  importCatalogFile,
  seedStore,
  setupStore,
  Shopper,
  TEST_ENV,
} from "./helpers";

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

    it("applies the config again without touching the products", async () => {
      const { Modules } = await import("@medusajs/framework/utils");
      const products = getContainer().resolve(Modules.PRODUCT);
      const [mug] = await products.listProducts({ handle: "sample-mug" });
      await products.updateProducts(mug.id, { title: "Edited in the admin" });
      const { supplierSync } = await getRuntime(getContainer());
      const rates = jest.spyOn(supplierSync, "syncRates").mockRejectedValue(new Error("down"));
      await setupStore(getContainer());
      rates.mockRestore();
      expect((await products.retrieveProduct(mug.id)).title).toBe("Edited in the admin");
    });

    it("uploads the pictures of a catalog file once, and samples only into an empty store", async () => {
      const container = getContainer();
      const folder = await mkdtemp(join(tmpdir(), "catalog-"));
      await writeFile(join(folder, "mug.png"), Buffer.from("89504e470d0a1a0a", "hex"));
      const file = join(folder, "catalog.json");
      const [sample] = catalog.products;
      const write = (images: string[], skus = ["OWN"], option?: string) =>
        writeFile(
          file,
          JSON.stringify({
            products: [
              {
                ...sample,
                handle: "own-mug",
                categories: [],
                attributes: {},
                translations: {},
                images,
                variants: skus.map((sku) => ({
                  sku,
                  title: sku,
                  ...(option && { options: { [option]: sku } }),
                  weightG: 10,
                  prices: { eur: 1 },
                  stock: 4,
                })),
              },
            ],
          }),
        );
      await write(["mug.png"]);
      expect(await importCatalogFile(container, file, { onlyWhenEmpty: true })).toBeNull();
      expect(await importCatalogFile(container, file)).toEqual({ created: 1, updated: 0 });
      const { Modules } = await import("@medusajs/framework/utils");
      const products = container.resolve(Modules.PRODUCT);
      const thumbnail = async () =>
        (await products.listProducts({ handle: "own-mug" }))[0].thumbnail;
      const first = await thumbnail();
      expect(first).toMatch(/mug\.png$/);
      expect(await importCatalogFile(container, file)).toEqual({ created: 0, updated: 1 });
      expect(await thumbnail()).toBe(first);

      // A variant added later can be sold too, whatever added it.
      await write(["mug.png"], ["OWN", "OWN-2"]);
      expect(await importCatalogFile(container, file)).toEqual({ created: 0, updated: 1 });
      const inventory = container.resolve(Modules.INVENTORY);
      const [item] = await inventory.listInventoryItems({ sku: "OWN-2" });
      const levels = () => inventory.listInventoryLevels({ inventory_item_id: item!.id });
      expect((await levels()).map((level) => Number(level.stocked_quantity))).toEqual([4]);
      await inventory.deleteInventoryLevels((await levels()).map(({ id }) => id));
      const [variant] = await products.listProductVariants({ sku: "OWN-2" });
      const { catalogSync } = await getRuntime(container);
      await catalogSync.setStock(new Map([[variant!.id, 7]]));
      expect((await levels()).map((level) => Number(level.stocked_quantity))).toEqual([7]);

      // The options of a product can change with its variants.
      await write(["mug.png"], ["OWN", "OWN-2", "OWN-3"], "Size");
      expect(await importCatalogFile(container, file)).toEqual({ created: 0, updated: 1 });
      const [sized] = await products.listProducts(
        { handle: "own-mug" },
        { relations: ["options", "variants.options"] },
      );
      expect(sized.options.map(({ title }) => title)).toEqual(["Size"]);
      expect(
        sized.variants.map(({ sku, options }) => [sku, options.map(({ value }) => value)]).sort(),
      ).toEqual(["OWN", "OWN-2", "OWN-3"].map((sku) => [sku, [sku]]));
      await write(["missing.png"]);
      await expect(importCatalogFile(container, file)).rejects.toThrow("missing.png");
      await write(["../mug.png"]);
      await expect(importCatalogFile(container, file)).rejects.toThrow("images");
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
      const { eventStore, supply } = await getRuntime(getContainer());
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

    it("never drops a paid order that cannot be routed, and alerts once a day", async () => {
      const { supply, lifecycle, alerts } = await getRuntime(getContainer());
      const raise = jest.spyOn(alerts, "raise");
      const [mapping] = await supply.listSupplierProducts({
        variant_id: await shopper.variantId("MUG"),
      });
      await supply.updateSupplierProducts({ id: mapping.id, variant_id: "unmapped" });
      const order = await shopper.buy([{ sku: "MUG", quantity: 1 }]);
      const waiting = async () =>
        (await supply.listUnroutedOrders({ order_id: order.id })) as { attempts: number }[];
      // The order is tried when it is placed, then when its payment is captured.
      await eventually(async () => (await waiting())[0]?.attempts === 2);

      const start = Date.now();
      const later = (hours: number) => new Date(start + hours * 3_600_000);
      for (const hours of [2, 4, 6]) await lifecycle.recover(later(hours));
      expect(await waiting()).toMatchObject([{ attempts: 5 }]);
      expect(raise).toHaveBeenCalledTimes(1);
      // The next attempt waits, so an order is not tried at every run of the job.
      await lifecycle.recover(later(6.5));
      expect(await waiting()).toMatchObject([{ attempts: 5 }]);
      await lifecycle.recover(later(30));
      expect(raise).toHaveBeenCalledTimes(2);

      await supply.updateSupplierProducts({ id: mapping.id, variant_id: mapping.variant_id });
      await lifecycle.recover(later(24 * 30));
      expect(await waiting()).toEqual([]);
      const [routed] = await supply.listSupplierOrders({ order_id: order.id });
      expect(routed.handoff_status).toBe("SUBMITTED");
      raise.mockRestore();
    });

    it("follows the supplier until delivery", async () => {
      const { supply, suppliers, status, orders, eventStore } = await getRuntime(getContainer());
      const order = await shopper.buy([{ sku: "MUG", quantity: 1 }]);
      const { id, supplier_ref } = await eventually(async () => {
        const [found] = await supply.listSupplierOrders({ order_id: order.id });
        return found?.supplier_ref && found;
      });
      const sandbox = (
        globalThis as unknown as { sandbox: { setStatus: (...a: string[]) => void } }
      ).sandbox;
      sandbox.setStatus(supplier_ref!, "delivered");
      await status.onSupplierUpdate((await suppliers.active()).id, supplier_ref!);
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
