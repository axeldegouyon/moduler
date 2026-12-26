import { render, screen } from "@testing-library/react";
import { MDXRemote } from "next-mdx-remote/rsc";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { Store, storeConfig } from "../testing/fixtures.js";
import { PageContent } from "./page-content.js";
import { type Page, PageLibrary } from "./page-library.js";

const file = (slug: string, over: object = {}) => ({
  slug,
  title: `File ${slug}`,
  description: "",
  kind: "legal",
  products: [],
  footer: true,
  source: "From the file",
  version: "1",
  ...over,
});
const text = (locale: string, path: string, title: string) => ({
  locale,
  path,
  title,
  description: "",
  seo: { title: null, description: null },
  version: "2026-12-26.2",
  updated_at: "2026-12-26T10:00:00.000Z",
});
const picture = { url: "https://x.test/a.webp", width: 10, height: 5, alt: { fr: "Une lampe" } };
const WRITTEN = [
  {
    id: "page_terms",
    type: "LEGAL",
    role: "cookies",
    tags: [],
    hero: null,
    published_at: "2026-12-26T10:00:00.000Z",
    texts: [text("fr", "politique-cookies", "Politique")],
  },
  {
    id: "page_blog",
    type: "BLOG",
    role: null,
    tags: ["light"],
    hero: picture,
    published_at: "2026-12-26T10:00:00.000Z",
    texts: [text("en", "blog/lamp", "Lamp"), text("fr", "blog/lampe", "Lampe")],
  },
];

/** @returns The pages of a store with these files and pages of the admin. */
function library(pages: object[] = WRITTEN) {
  const call = vi.fn(async (path: string, _request?: object) =>
    path === "/store/moduler/pages" ? { pages } : { content: "Bonjour", media: { m1: picture } },
  );
  const files = {
    list: (locale: string) =>
      ["terms", "cookies", "guides/a"].map((slug) => ({ ...file(slug), locale }) as never),
  };
  return { call, pages: new PageLibrary(files, { call: call as never }, ["en", "fr", "fr-BE"]) };
}

describe("PageLibrary", () => {
  it("replaces a file by the page of the admin that has its role, in its language only", async () => {
    const { pages } = library();
    const slugs = async (locale: string) => (await pages.list(locale)).map(({ slug }) => slug);
    expect(await slugs("fr")).toEqual(["politique-cookies", "blog/lampe", "terms", "guides/a"]);
    expect(await slugs("en")).toEqual(["blog/lamp", "terms", "cookies", "guides/a"]);
    expect(await pages.pathOf("fr", "cookies")).toBe("/politique-cookies");
    expect(await pages.pathOf("en", "cookies")).toBe("/cookies");
    expect(await pages.policyVersion("fr")).toBe("2026-12-26.2");
    expect(await pages.policyVersion("en")).toBe("1");
  });

  it("gives a country the page of its language, with its pictures described", async () => {
    const { pages, call } = library();
    const page = await pages.find("fr-BE", "blog/lampe");
    expect(page).toMatchObject({
      locale: "fr-BE",
      format: "md",
      kind: "blog",
      footer: false,
      source: "Bonjour",
      hero: { alt: "Une lampe" },
      media: { m1: { alt: "Une lampe" } },
      paths: { en: "blog/lamp", fr: "blog/lampe", "fr-BE": "blog/lampe" },
    });
    expect(call).toHaveBeenLastCalledWith("/store/moduler/pages/page_blog/content", {
      query: { locale: "fr-BE" },
      cacheTag: "pages",
    });
    expect(await pages.find("en", "guides/a")).toMatchObject({ format: "mdx", id: null });
    expect(await pages.find("en", "none")).toBeNull();
  });

  it("finds a page from its address in another language, or that of the file it replaces", async () => {
    const { pages } = library();
    expect(await pages.moved("fr", "blog/lamp")).toBe("blog/lampe");
    expect(await pages.moved("fr", "cookies")).toBe("politique-cookies");
    expect(await pages.moved("en", "politique-cookies")).toBeNull();
    expect(await pages.moved("en", "none")).toBeNull();
  });
});

describe("a page written in the admin", () => {
  const show = async (source: string, over: Partial<Page> = {}) => {
    const page = {
      locale: "fr",
      format: "md",
      role: null,
      source,
      media: { m1: { ...picture, alt: "Une lampe" } },
      ...over,
    } as Page;
    const outer = PageContent({ page, catalog: {} as never, config: storeConfig() });
    const inner = (outer.type as (props: object) => ReactElement<{ children: ReactElement[] }>)(
      outer.props as object,
    );
    const [content, form] = inner.props.children;
    const written = await (MDXRemote as unknown as (props: unknown) => Promise<ReactElement>)(
      content!.props,
    );
    return render(
      <Store>
        {written}
        {form}
      </Store>,
    );
  };

  it("runs nothing that its text contains", async () => {
    const { container } = await show(
      [
        "# Title",
        '<script>alert(1)</script><img src=x onerror="alert(1)">',
        "[bad](javascript:alert(1)) [other](//evil.test) [data](data:text/html,x)",
        "{process.env.SECRET} <Setting name='x' />",
        "import fs from 'fs'",
        "![tracker](https://evil.test/pixel.png)",
      ].join("\n\n"),
    );
    expect(container.querySelector("script, img, h1")).toBeNull();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Title");
    const targets = [...container.querySelectorAll("a")].map((link) => link.getAttribute("href"));
    expect(targets).toEqual(["#", "#", "#"]);
    expect(container.textContent).toContain("{process.env.SECRET}");
  });

  it("shows the settings, the pictures of the library, tables and links of its language", async () => {
    const { container } = await show(
      "{{returns.windowDays}} jours, {{economics.marginFloorPercent}}. [CGV](/terms)\n\n" +
        "![](media:m1) ![Autre](media:m1) ![](media:none)\n\n| a | b |\n|---|---|\n| 1 | 2 |",
    );
    expect(container.textContent).toContain(`${storeConfig().returns.windowDays} jours, –.`);
    expect(screen.getByRole("link", { name: "CGV" }).getAttribute("href")).toBe("/fr/terms");
    expect([...container.querySelectorAll("img")].map((image) => image.alt)).toEqual([
      "Une lampe",
      "Autre",
    ]);
    expect(container.querySelectorAll("td")).toHaveLength(2);
  });

  it("adds the form to the contact page", async () => {
    const { container } = await show("Write to us", { role: "contact" });
    expect(container.querySelector("form")).not.toBeNull();
  });
});
