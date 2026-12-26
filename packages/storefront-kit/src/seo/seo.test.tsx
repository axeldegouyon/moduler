import { render } from "@testing-library/react";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkContent } from "../next-config.js";
import { REQUIRED_PAGES } from "../pages/page-list.js";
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

  it("prefers what the store wrote for search engines, and each language's own address", () => {
    const metadata = pageMetadata(config, {
      locale: "fr",
      path: "/blog/lampe",
      paths: { fr: "/blog/lampe", "fr-BE": "/blog/lampe" },
      title: "Choisir une lampe",
      description: "En bref",
      seo: { title: "Bien choisir sa lampe", description: null },
    });
    expect(metadata.title).toEqual({ absolute: "Bien choisir sa lampe" });
    expect(metadata.description).toBe("En bref");
    expect(metadata.openGraph).toMatchObject({ title: "Bien choisir sa lampe" });
    expect(metadata.alternates!.languages).toEqual({
      fr: "/fr/blog/lampe",
      "fr-BE": "/fr-BE/blog/lampe",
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
      pages: {
        list: async (locale) =>
          [
            ...(locale === "en"
              ? [{ id: null, slug: "guides/a", kind: "guide", paths: { en: "guides/a" } }]
              : []),
            { id: "page_1", slug: "x", kind: "page", paths: { en: "story", fr: "histoire" } },
          ] as never,
      },
    });
    expect(sitemap).toHaveLength(13);
    const at = (path: string) => sitemap.find(({ url }) => url === `http://localhost:3000${path}`);
    expect(at("/en/guides/a")!.alternates).toEqual({
      languages: { en: "http://localhost:3000/en/guides/a" },
    });
    expect(at("/fr/histoire")!.alternates!.languages).toEqual({
      en: "http://localhost:3000/en/story",
      fr: "http://localhost:3000/fr/histoire",
    });
    expect(at("/en/blog")).toBeDefined();
    expect(at("/fr/blog")).toBeUndefined();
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

describe("checkContent", () => {
  let directory: string;
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "content-"));
    for (const locale of config.locales) {
      mkdirSync(join(directory, locale));
      for (const slug of REQUIRED_PAGES) write(locale, slug, "Text");
    }
  });
  afterEach(() => rmSync(directory, { recursive: true }));
  const write = (locale: string, slug: string, text: string) =>
    writeFileSync(
      join(directory, locale, `${slug}.mdx`),
      `---\ntitle: A\ndescription: B\nversion: 1\n---\n${text}`,
    );

  it("stops the build without content", async () => {
    await expect(checkContent(config, "/nowhere")).rejects.toThrow(
      'en: the page "terms" is missing',
    );
  });

  it("stops the build when a page cannot be shown", async () => {
    write("en", "returns", '| Within |\n| --- |\n| <Setting name="returns.windowDays" /> days |');
    await expect(checkContent(config, directory)).resolves.toBeUndefined();
    write("en", "returns", '<Setting name="returns.windowDay" />');
    await expect(checkContent(config, directory)).rejects.toThrow(
      /^en\/returns\.mdx: .*Line 1: "returns\.windowDay" is not a setting a page can show/s,
    );
  });
});
