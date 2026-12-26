import { describe, expect, it } from "vitest";
import { liveConfig } from "../testing/fixtures.js";
import type { Backend, BackendRequest } from "./backend.js";
import { Catalog } from "./catalog.js";

const variant = (id: string, amount: number, original = amount, stock = 5) => ({
  id,
  sku: id,
  title: id,
  manage_inventory: true,
  allow_backorder: false,
  inventory_quantity: stock,
  options: [{ value: id, option: { title: "Size" } }],
  calculated_price: { calculated_amount: amount, original_amount: original, currency_code: "eur" },
});
const PRODUCT = {
  id: "prod_1",
  handle: "lamp",
  title: "Lamp",
  subtitle: null,
  description: null,
  thumbnail: null,
  metadata: {
    subscription_intervals_days: [60, 30],
    attributes: { colour: "oak", care: "dry" },
    attribute_translations: { fr: { colour: "chêne" } },
  },
  images: [{ url: "https://img.test/1.webp" }],
  categories: [{ id: "cat_1", handle: "lamps", name: "Lamps" }],
  options: [{ title: "Size" }],
  variants: [variant("L", 30, 30, 0), variant("S", 20, 25)],
};

function catalogOf(answers: Record<string, unknown>) {
  const calls: { path: string; query: Record<string, unknown> }[] = [];
  const backend = {
    call: async (path: string, { query = {} }: BackendRequest) => {
      calls.push({ path, query });
      return answers[path];
    },
  } as Backend;
  return { calls, catalog: new Catalog(backend, liveConfig()) };
}

const REGIONS = {
  "/store/regions": {
    regions: [
      { id: "reg_be", countries: [{ iso_2: "be" }] },
      { id: "reg_eu", countries: [{ iso_2: "fr" }] },
    ],
  },
};

describe("Catalog", () => {
  it("reads a product with its price before the sale and the lowest one of 30 days", async () => {
    const { catalog, calls } = catalogOf({
      ...REGIONS,
      "/store/products": { products: [PRODUCT], count: 1 },
      "/store/moduler/products/prod_1": {
        safety: null,
        claims: [],
        lowest_prior_prices: { S: 19, L: 28 },
        offers: { S: { tiers: [{ from: 3, amount: 17 }], components: [] } },
        rating: { count: 0, average: null },
      },
    });
    const product = (await catalog.getProduct("lamp", "fr-BE"))!;
    expect(calls.find((call) => call.path === "/store/products")!.query).toMatchObject({
      region_id: "reg_be",
      country_code: "be",
      locale: "fr-BE",
    });
    expect(product).toMatchObject({
      price: { amount: 20, compareAt: 25 },
      hasSeveralPrices: true,
      inStock: true,
      subscriptionIntervals: [30, 60],
      image: "https://img.test/1.webp",
      options: [{ title: "Size", values: ["L", "S"] }],
      attributes: { colour: "chêne", care: "dry" },
    });
    const [large, small] = product.variants;
    expect(small).toMatchObject({
      price: { compareAt: 25, lowestPrior: 19 },
      tiers: [{ from: 3, amount: 17 }],
    });
    // The lowest price is about sales only.
    expect(large).toMatchObject({ inStock: false, price: { compareAt: null, lowestPrior: null } });
  });

  it("reads every category, in the language of the page", async () => {
    const SEO = { title: "Les dernières lampes", description: null };
    const calls: Record<string, unknown>[] = [];
    const backend = {
      call: async (path: string, { query = {} }: BackendRequest) => {
        if (path === "/store/moduler/seo/categories") return { seo: { last: SEO } };
        calls.push(query);
        const last = { id: "last", handle: "last", name: "Dernière" };
        return { count: 101, product_categories: query.offset === 100 ? [last] : [] };
      },
    } as unknown as Backend;
    const catalog = new Catalog(backend, liveConfig());
    expect(await catalog.getCategory("last", "fr")).toMatchObject({
      name: "Dernière",
      seo: SEO,
    });
    expect(calls).toMatchObject([
      { offset: 0, locale: "fr" },
      { offset: 100, locale: "fr" },
    ]);
  });

  it("answers null for a product that does not exist", async () => {
    const { catalog } = catalogOf({ ...REGIONS, "/store/products": { products: [], count: 0 } });
    expect(await catalog.getProduct("nothing", "en")).toBeNull();
  });

  it("explains that the store was not seeded", async () => {
    const { catalog } = catalogOf({ "/store/regions": { regions: [] } });
    await expect(catalog.regionId("en")).rejects.toThrow("seed the store first");
  });

  it("does not ask for an empty list of products", async () => {
    const { catalog, calls } = catalogOf({});
    expect(await catalog.listProducts("en", { ids: [] })).toEqual({ products: [], count: 0 });
    expect(calls).toEqual([]);
  });

  it("does not suggest the product being read", async () => {
    const { catalog } = catalogOf({
      ...REGIONS,
      "/store/products": { products: [PRODUCT, { ...PRODUCT, id: "prod_2" }], count: 2 },
    });
    const related = await catalog.listRelated({ id: "prod_1", categories: [] } as never, "en");
    expect(related.map((product) => product.id)).toEqual(["prod_2"]);
  });
});
