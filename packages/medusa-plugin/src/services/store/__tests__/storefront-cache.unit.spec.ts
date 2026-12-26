import { REVALIDATE_HEADER, StorefrontCache } from "../storefront-cache";

const logger = { warn: jest.fn() };
const cacheWith = (http: jest.Mock, secret: string | undefined = "secret") =>
  new StorefrontCache("http://storefront", secret, logger, http as typeof fetch, 5);

describe("StorefrontCache", () => {
  beforeEach(() => jest.clearAllMocks());

  it("refreshes once for the changes that come together, and again for a later one", async () => {
    const http = jest.fn(async () => new Response());
    const cache = cacheWith(http);
    await Promise.all([cache.expireCatalog(), cache.expireCatalog(), cache.expireCatalog()]);
    expect(http).toHaveBeenCalledTimes(1);
    expect(http).toHaveBeenCalledWith(
      "http://storefront/api/store/revalidate?what=catalog",
      expect.objectContaining({ headers: { [REVALIDATE_HEADER]: "secret" } }),
    );
    await cache.expireCatalog();
    expect(http).toHaveBeenCalledTimes(2);
  });

  it("says at once that a setting changed", async () => {
    const http = jest.fn(async () => new Response());
    await cacheWith(http).expireSettings();
    expect(http).toHaveBeenCalledWith(
      "http://storefront/api/store/revalidate?what=settings",
      expect.anything(),
    );
  });

  it("only reports a storefront that is down or refuses", async () => {
    await cacheWith(jest.fn(async () => Promise.reject(new Error("down")))).expireCatalog();
    await cacheWith(jest.fn(async () => new Response(null, { status: 401 }))).expireCatalog();
    expect(logger.warn.mock.calls).toEqual([
      ["The storefront did not answer the refresh"],
      ["The storefront refused to refresh (401)"],
    ]);
  });

  it("does nothing without a secret", async () => {
    const http = jest.fn();
    const cache = new StorefrontCache("http://storefront", undefined, logger, http, 5);
    await cache.expireCatalog();
    expect(http).not.toHaveBeenCalled();
  });
});
