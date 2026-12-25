import { type CacheEntry, catalogOnly, isCatalog } from "../service";

const kept: string[] = [];
const Cache = catalogOnly(
  class {
    async set(entry: CacheEntry): Promise<void> {
      kept.push(entry.key);
    }
  },
);
const row = { data: [{ id: "1" }] };

describe("the cache of the catalog", () => {
  beforeEach(() => (kept.length = 0));

  it.each([
    [["Product:prod_1", "ProductVariant:list:*", "Price:price_1", "Translation:list:*"]],
    [["ProductCategory:pcat_1"]],
    [["Region:reg_1", "Country:fr"]],
  ])("keeps %j", async (tags) => {
    await new Cache().set({ key: "a", data: row, tags });
    expect(kept).toEqual(["a"]);
  });

  it.each([
    "Cart",
    "Customer",
    "CustomerGroup",
    "Order",
    "Payment",
    "Promotion",
    "InventoryItem",
    "InventoryLevel",
    "ReservationItem",
    "LinkSalesChannelStockLocation",
    "ApiKey",
    "RbacRole",
    "SomethingNew",
  ])("never keeps %s, even next to a product", async (entity) => {
    const tags = ["Product:prod_1", `${entity}:list:*`];
    await new Cache().set({ key: "a", data: row, tags });
    expect(kept).toEqual([]);
  });

  it("does not keep what it cannot recognise", () => {
    expect(isCatalog([])).toBe(false);
    expect(isCatalog(undefined)).toBe(false);
  });

  it("does not remember that a product is missing", async () => {
    const tags = ["Translation:list:*"];
    await new Cache().set({ key: "a", data: { data: [], metadata: { count: 0 } }, tags });
    await new Cache().set({ key: "b", data: [], tags });
    expect(kept).toEqual([]);
  });
});
