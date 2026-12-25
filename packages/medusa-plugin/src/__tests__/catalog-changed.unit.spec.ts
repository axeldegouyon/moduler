import onCatalogChanged, { config } from "../subscribers/catalog-changed";

const steps: string[] = [];
let refresh: () => Promise<void>;
jest.mock("../runtime", () => ({
  getRuntime: () => ({
    storefrontCache: { expireCatalog: () => refresh() },
  }),
}));

/** @param cache Medusa's cache, or undefined without Redis. @returns What a subscriber receives. */
const event = (cache?: object) => ({ container: { resolve: () => cache } }) as never;

describe("a change of the catalog", () => {
  beforeEach(() => {
    steps.length = 0;
    refresh = async () => void steps.push("pages");
  });

  it("forgets the products of the backend before the pages are rebuilt", async () => {
    await onCatalogChanged(
      event({ clear: async ({ tags }: { tags: string[] }) => void steps.push(...tags) }),
    );
    expect(steps).toEqual(["Product:list:*", "pages"]);
  });

  it("does not hold back the next event while the pages are rebuilt", async () => {
    refresh = () => new Promise(() => {});
    await expect(onCatalogChanged(event())).resolves.toBeUndefined();
  });

  it("works without a cache in the backend", async () => {
    await onCatalogChanged(event());
    expect(steps).toEqual(["pages"]);
  });

  it("covers sales, which change prices without changing a product", () => {
    expect(config.event).toEqual(
      expect.arrayContaining(["price-list.updated", "price-list.prices_removed"]),
    );
  });
});
