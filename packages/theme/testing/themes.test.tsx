import {
  publicSettings,
  readSettings,
  defineStoreConfig,
  type StoreSettings,
} from "@modulerjs/config";
import {
  StoreProvider,
  createMessages,
  type Translate,
  translator,
} from "@modulerjs/storefront-kit";
import { type Theme, type ThemeContext, THEME_TOKENS } from "@modulerjs/storefront-kit/theme";
import {
  blogView,
  categoryView,
  contentView,
  createStorefront,
  homeView,
  landingView,
  productView,
  readContext,
} from "@modulerjs/storefront-kit/server";
import { cleanup, render, screen, within } from "@testing-library/react";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import defaultTheme from "../default/index.js";

/** Every theme of the package: each one keeps the same promises. */
const THEMES: Record<string, Theme<string>> = {
  default: defaultTheme as unknown as Theme<string>,
};

const config = defineStoreConfig(
  {
    id: "sample",
    defaultLocale: "en",
    locales: ["en", "fr"],
    defaultRegion: "eu",
    regions: [
      {
        id: "eu",
        name: "Europe",
        currency: "eur",
        countries: ["fr"],
        defaultLocale: "en",
        vatRates: { fr: 20 },
      },
    ],
  },
  [],
  {},
);
const { settings } = readSettings({ "identity.name": "Sample Store" });
const lamps = { id: "cat_1", handle: "lamps", name: "Lamps" };
const product = (id: string, title: string) => ({
  id,
  handle: id,
  title,
  subtitle: "Warm light",
  description: "Made of oak.",
  thumbnail: null,
  metadata: null,
  images: [],
  categories: [lamps],
  options: [],
  variants: [
    {
      id: `variant_${id}`,
      sku: id,
      title: "One",
      manage_inventory: false,
      allow_backorder: false,
      options: [],
      calculated_price: { calculated_amount: 20, original_amount: 20, currency_code: "eur" },
    },
  ],
});
const PRODUCTS = [product("lamp", "Oak lamp"), product("set", "Evening set")];
const written = (id: string, type: string, path: string, title: string, over: object = {}) => ({
  id,
  type,
  role: null,
  tags: ["light"],
  hero: { url: "/static/a.webp", width: 30, height: 20, alt: { en: "A lit lamp" } },
  published_at: "2026-12-26T10:00:00.000Z",
  texts: [
    {
      locale: "en",
      path,
      title,
      description: `About ${title}`,
      seo: { title: null, description: null },
      version: "2026-12-26.1",
      updated_at: "2026-12-26T10:00:00.000Z",
    },
  ],
  ...over,
});

/** @param url An address of the backend. @returns Its answer. */
function answer(url: URL): object {
  const { pathname, searchParams } = url;
  const handle = searchParams.get("handle");
  if (pathname === "/store/moduler/settings") return publicSettings(settings as StoreSettings);
  if (pathname === "/store/regions") {
    return { regions: [{ id: "reg_1", countries: [{ iso_2: "fr" }] }] };
  }
  if (pathname === "/store/products") {
    const products = PRODUCTS.filter((item) => !handle || item.handle === handle);
    return { products, count: products.length };
  }
  if (pathname === "/store/product-categories") {
    return {
      product_categories: [
        { ...lamps, description: "All lamps", parent_category: null, category_children: [] },
      ],
      count: 1,
    };
  }
  if (pathname === "/store/moduler/seo/categories") return { seo: {} };
  if (pathname === "/store/moduler/pages") {
    return {
      pages: [
        written("p1", "BLOG", "blog/choose", "Choose a lamp"),
        written("p2", "BLOG", "blog/care", "Care for a lamp", { hero: null }),
        written("p3", "LEGAL", "conditions", "Terms", { role: "terms" }),
        written("p4", "PAGE", "story", "Our story"),
      ],
    };
  }
  if (pathname.endsWith("/content")) return { content: "Text", media: {} };
  if (pathname.endsWith("/reviews")) return { reviews: [], count: 0, average: null };
  const part = { product_id: "lamp", title: "Oak lamp", quantity: 2 };
  return {
    safety: null,
    claims: [],
    lowest_prior_prices: {},
    offers: pathname.endsWith("/set") ? { variant_set: { tiers: [], components: [part] } } : {},
    rating: { count: 0, average: null },
    seo: null,
  };
}

let directory: string;
beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), "theme-"));
  mkdirSync(join(directory, "en"));
  writeFileSync(
    join(directory, "en/cookies.mdx"),
    "---\ntitle: Cookies\ndescription: a\nversion: 1\nfooter: true\n---\n",
  );
});
afterAll(() => rmSync(directory, { recursive: true }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** @returns The storefront, what a theme receives, and how to show a part of it. */
async function open() {
  vi.stubGlobal("fetch", async (input: URL | string) =>
    // The cart, which the browser asks for, stays empty.
    Response.json(String(input).startsWith("/") ? {} : answer(new URL(String(input)))),
  );
  const store = createStorefront({
    config,
    backendUrl: "http://backend.test",
    publishableKey: "pk_1",
    contentDirectory: directory,
  });
  const messages = createMessages("en");
  // A text of the store is shown by its key.
  const write = translator(messages, "en") as Translate<string>;
  const t: Translate<string> = (key, values) => (key in messages ? write(key, values) : key);
  const context = (await readContext(store, {
    locale: "en",
    t,
    paymentMethods: ["Visa"],
  })) as ThemeContext<string>;
  const publicConfig = await store.readPublicConfig();
  const show = (children: ReactNode) =>
    render(
      <StoreProvider config={publicConfig} locale="en" messages={messages} policyVersion="1">
        {children}
      </StoreProvider>,
    );
  return { store, context, show };
}

describe.each(Object.entries(THEMES))("the theme %s", (name, theme) => {
  it("gives a value to every variable that the kit draws with", () => {
    const styles = readFileSync(join(import.meta.dirname, `../${name}/tokens.css`), "utf8");
    const missing = THEME_TOKENS.filter((token) => !styles.includes(`${token}:`));
    expect(missing).toEqual([]);
  });

  it("leads to the categories, the pages of the footer, the blog and what the law asks", async () => {
    const { context, show } = await open();
    const { container } = show(<theme.Layout context={context}>The page</theme.Layout>);
    expect(screen.getByRole("main").textContent).toBe("The page");
    expect(screen.getByRole("main").id).toBe("content");
    const targets = [...container.querySelectorAll("a")].map((link) => link.getAttribute("href"));
    for (const path of ["", "/categories/lamps", "/blog", "/conditions", "/story", "/cookies"]) {
      expect(targets).toContain(`/en${path}`);
    }
    for (const path of ["/withdrawal", "/order-status", "/privacy-request", "/account"]) {
      expect(targets).toContain(`/en${path}`);
    }
    expect(targets).not.toContain("/en/blog/care");
    expect(screen.getAllByText("Sample Store").length).toBeGreaterThan(0);
  });

  it("shows the products and the articles on the home page", async () => {
    const { store, context, show } = await open();
    const view = await homeView(store, context, { title: "Home", description: "" });
    show(<theme.Home {...view.props} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Oak lamp" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Choose a lamp" })).toBeDefined();
  });

  it("lets the visitor buy a product and a bundle", async () => {
    const { store, context, show } = await open();
    const view = (await productView(store, context, "lamp"))!;
    const Product = theme.productLayout(view.props.product);
    show(<Product {...view.props} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Oak lamp");
    expect(screen.getAllByRole("button", { name: "Add to cart" }).length).toBeGreaterThan(0);
    cleanup();
    const landing = (await landingView(store, context, "set"))!;
    show(<theme.Landing {...landing.props} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Evening set");
    expect(await landingView(store, context, "lamp")).toBeNull();
    expect(await productView(store, context, "none")).toBeNull();
  });

  it("lists the products of a category", async () => {
    const { store, context, show } = await open();
    const view = (await categoryView(store, context, "lamps"))!;
    const Category = theme.categoryLayout(view.props.category);
    show(<Category {...view.props} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Lamps");
    expect(screen.getByRole("link", { name: "Evening set" })).toBeDefined();
    expect(await categoryView(store, context, "lamps", 2)).toBeNull();
    expect(await categoryView(store, context, "none")).toBeNull();
  });

  it("lists the articles, and suggests the others below one", async () => {
    const { store, context, show } = await open();
    const blog = (await blogView(store, context, { title: "Blog" }))!;
    show(<theme.Blog {...blog.props} />);
    expect(screen.getByRole("link", { name: "Care for a lamp" })).toBeDefined();
    expect(blog.metadata.alternates!.languages).toEqual({
      en: "/en/blog",
      "x-default": "/en/blog",
    });
    cleanup();
    const view = (await contentView(store, context, "blog/choose"))!;
    show(<theme.Content {...view.props}>The article</theme.Content>);
    const article = screen.getByRole("article");
    expect(within(article).getByRole("heading", { level: 1 }).textContent).toBe("Choose a lamp");
    expect(within(article).getByRole("img", { name: "A lit lamp" })).toBeDefined();
    expect(article.textContent).toContain("The article");
    expect(screen.getByRole("link", { name: "Care for a lamp" })).toBeDefined();
    expect(view.metadata.openGraph).toMatchObject({ images: ["/static/a.webp"] });
    expect(view.data).toMatchObject([{ "@type": "BlogPosting" }, { "@type": "BreadcrumbList" }]);
    expect(await contentView(store, context, "none")).toBeNull();
  });

  it("suggests a product after an order", async () => {
    const { store, context, show } = await open();
    const { products } = await store.catalog.listProducts("en", { limit: 1 });
    show(<theme.AfterPurchase context={context} products={products} />);
    expect(screen.getByRole("link", { name: "Oak lamp" })).toBeDefined();
  });
});

describe("the stylesheet of the kit", () => {
  it("only draws with the variables that themes promise", () => {
    const file = new URL(import.meta.resolve("@modulerjs/storefront-kit/styles.css"));
    const used = readFileSync(file, "utf8").matchAll(/var\((--[a-z0-9-]+)\)/g);
    const unknown = new Set([...used].map((match) => match[1]!));
    for (const token of THEME_TOKENS) unknown.delete(token);
    expect([...unknown]).toEqual([]);
  });
});
