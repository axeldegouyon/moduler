import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { checkContent, securityHeaders } from "../next-config.js";
import { product, storeConfig } from "../testing/fixtures.js";
import {
  breadcrumbsData,
  buildRobots,
  buildSitemap,
  JsonLd,
  pageMetadata,
  productData,
} from "./seo.js";

const config = storeConfig();

describe("pageMetadata", () => {
  it("names the canonical address and the other languages", () => {
    const { alternates } = pageMetadata(config, { locale: "fr", path: "/terms", title: "CGV" });
    expect(alternates).toEqual({
      canonical: "/fr/terms",
      languages: {
        en: "/en/terms",
        fr: "/fr/terms",
        "fr-BE": "/fr-BE/terms",
        "x-default": "/en/terms",
      },
    });
  });

  it("keeps a private page out of search engines", () => {
    const page = { locale: "en", path: "/account", title: "Account", isPrivate: true };
    expect(pageMetadata(config, page).robots).toEqual({ index: false, follow: false });
  });
});

describe("buildSitemap", () => {
  it("lists each page in every language it exists in", async () => {
    const sitemap = await buildSitemap({
      config,
      catalog: {
        listCategories: async () => [{ handle: "lamps" }] as never,
        listHandles: async () => [{ handle: "lamp", updatedAt: "2026-01-01" }],
      },
      pages: { list: (locale) => (locale === "en" ? [{ slug: "guides/a" }] : []) as never },
    });
    expect(sitemap).toHaveLength(10);
    expect(sitemap.at(-1)).toEqual({
      url: "http://localhost:3000/en/guides/a",
      alternates: { languages: { en: "http://localhost:3000/en/guides/a" } },
    });
    expect(sitemap[6]).toMatchObject({
      url: "http://localhost:3000/en/products/lamp",
      lastModified: "2026-01-01",
    });
  });
});

describe("structured data", () => {
  it("describes the price, stock and rating of a product", () => {
    expect(productData(config, product, "en")).toMatchObject({
      aggregateRating: { ratingValue: 4.6, reviewCount: 12 },
      offers: [
        { price: "20.00", priceCurrency: "EUR", availability: "https://schema.org/InStock" },
        { price: "30.00", availability: "https://schema.org/OutOfStock" },
      ],
    });
  });

  it("claims no rating without a review", () => {
    const data = productData(config, { ...product, rating: { count: 0, average: null } }, "en");
    expect(data).not.toHaveProperty("aggregateRating");
  });

  it("numbers the breadcrumbs", () => {
    const items = [
      { name: "Home", path: "/" },
      { name: "Lamps", path: "/categories/lamps" },
    ];
    expect(breadcrumbsData(config, "en", items)).toMatchObject({
      itemListElement: [
        { position: 1, item: "http://localhost:3000/en" },
        { position: 2, item: "http://localhost:3000/en/categories/lamps" },
      ],
    });
  });

  it("cannot be closed by a text of the catalog", () => {
    const { container } = render(
      <JsonLd data={{ name: "</script><img src=x onerror=alert(1)>" }} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).toContain("\\u003c/script>");
  });
});

describe("robots", () => {
  it("closes the pages about one visitor", () => {
    expect(buildRobots(config).rules).toMatchObject({
      disallow: expect.arrayContaining(["/api/", "/*/checkout$"]),
    });
  });
});

describe("securityHeaders", () => {
  const policyOf = (overrides = {}, options = {}) =>
    securityHeaders(storeConfig(overrides), options)[0]!.headers.find(
      ({ key }) => key === "Content-Security-Policy",
    )!.value;

  it("allows only the third parties the store uses", () => {
    expect(policyOf()).toContain("https://js.stripe.com");
    expect(policyOf()).not.toMatch(/paypal|facebook|unsafe-eval/);
    expect(policyOf()).toContain("frame-ancestors 'none'");
    expect(policyOf({ flags: { metaCapi: true }, analytics: { metaPixelId: "1" } })).toContain(
      "https://connect.facebook.net",
    );
  });
});

describe("checkContent", () => {
  it("stops the build without content", () => {
    expect(() => checkContent(config, "/nowhere")).toThrow('en: the page "terms" is missing');
  });
});
