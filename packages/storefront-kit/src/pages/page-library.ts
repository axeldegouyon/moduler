import { BLOG_PATH, type PageRole, PAGE_ROLES, translationFor } from "@modulerjs/config";
import { type Backend, PAGES_TAG } from "../data/backend.js";
import type { Seo } from "../data/types.js";
import type { Page as FilePage, PageList } from "./page-list.js";
import { isGuide } from "./page-list.js";

/** A picture of the media library, in the language of the page. */
export interface PagePicture {
  url: string;
  width: number;
  height: number;
  /** What it shows; empty when nobody described it. */
  alt: string;
}

/** A page as lists show it, wherever it was written. */
export interface PageSummary {
  /** Set on a page of the editor. */
  id: string | null;
  locale: string;
  /** Its address in its language, for example `blog/how-to-choose`. */
  slug: string;
  title: string;
  description: string;
  /** `blog` and the kinds of guides are articles; see `isArticle`. */
  kind: "page" | "legal" | "blog" | "guide" | "comparison" | "listicle" | "advertorial";
  /** What the store uses it for, such as `terms`. */
  role: PageRole | null;
  tags: string[];
  /** Its main picture, which is also the one of the links shared to it. */
  hero: PagePicture | null;
  /** The handle of the category it belongs to. */
  category: string | null;
  /** The handles of the products it recommends. */
  products: string[];
  /** Whether the footer links to it. */
  footer: boolean;
  /** The version that visitors agree to. */
  version: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
  seo: Seo | null;
  /** Its address in each language that has it. */
  paths: Record<string, string>;
}

/** A page with its content. */
export interface Page extends PageSummary {
  /** Components are only for the files of the store, which are part of its code. */
  format: "md" | "mdx";
  source: string;
  /** The pictures of the library that the content shows, by id. */
  media: Record<string, PagePicture>;
}

/** A picture as the backend gives it. */
type RawPicture = Omit<PagePicture, "alt"> & { alt: Record<string, string> };

/** A page as the backend lists it. */
interface RawPage {
  id: string;
  type: "PAGE" | "LEGAL" | "BLOG";
  role: PageRole | null;
  tags: string[];
  hero: RawPicture | null;
  published_at: string;
  texts: {
    locale: string;
    path: string;
    title: string;
    description: string;
    seo: Seo;
    version: string;
    updated_at: string;
  }[];
}

const KINDS = { PAGE: "page", LEGAL: "legal", BLOG: "blog" } as const;

/** @param page A page. @returns Whether it is something to read, such as an article or a guide. */
export function isArticle({ kind }: Pick<PageSummary, "kind">): boolean {
  return kind === "blog" || isGuide(kind);
}

/**
 * Every page of the store: those written in the admin, and the files of `store/content`. A page
 * of the admin replaces the file that has the same address or the same role in its language.
 */
export class PageLibrary {
  /**
   * @param files The files of the store.
   * @param backend Where the pages of the admin are.
   * @param locales The languages of the store.
   */
  constructor(
    private readonly files: Pick<PageList, "list">,
    private readonly backend: Pick<Backend, "call">,
    private readonly locales: readonly string[],
  ) {}

  /**
   * List the pages of a language, the most recent articles first.
   *
   * @param locale The language. `fr-BE` uses the pages of `fr` that it has no version of.
   * @returns The pages, without their content.
   */
  async list(locale: string): Promise<PageSummary[]> {
    const written = (await this.written()).flatMap((page) => summarize(page, locale, this.locales));
    const slugs = new Set(written.map((page) => page.slug));
    const roles = new Set(written.map((page) => page.role));
    const kept = this.files
      .list(locale)
      .filter(({ slug }) => !slugs.has(slug) && !(isRole(slug) && roles.has(slug)));
    return [...written, ...kept.map((file) => this.describeFile(file))];
  }

  /**
   * Read a page.
   *
   * @param locale The language.
   * @param slug Its address.
   * @returns The page, or null when there is none.
   */
  async find(locale: string, slug: string): Promise<Page | null> {
    const page = (await this.list(locale)).find((candidate) => candidate.slug === slug);
    if (!page) return null;
    if (!page.id) {
      const { source } = this.files.list(locale).find((file) => file.slug === slug)!;
      return { ...page, format: "mdx", source, media: {} };
    }
    const { content, media } = await this.backend.call<{
      content: string;
      media: Record<string, RawPicture>;
    }>(`/store/moduler/pages/${page.id}/content`, {
      query: { locale: page.locale },
      cacheTag: PAGES_TAG,
    });
    return {
      ...page,
      format: "md",
      source: content,
      media: Object.fromEntries(
        Object.entries(media).map(([id, picture]) => [id, inLanguage(picture, locale)]),
      ),
    };
  }

  /**
   * Find the page that has a role.
   *
   * @param locale The language.
   * @param role What the store uses it for.
   * @returns The page, or null.
   */
  async withRole(locale: string, role: PageRole): Promise<PageSummary | null> {
    return (await this.list(locale)).find((page) => page.role === role) ?? null;
  }

  /**
   * Get the address of the page that has a role, for a link.
   *
   * @param locale The language.
   * @param role What the store uses it for.
   * @returns The address without the language, for example `/terms`.
   */
  async pathOf(locale: string, role: PageRole): Promise<string> {
    return `/${(await this.withRole(locale, role))?.slug ?? role}`;
  }

  /**
   * Find where a page is, from an address it has in another language, or from the address of a
   * file that a page of the admin replaces.
   *
   * @param locale The language of the visitor.
   * @param slug The address that nothing has in this language.
   * @returns The address in this language, or null.
   */
  async moved(locale: string, slug: string): Promise<string | null> {
    if (isRole(slug)) return (await this.withRole(locale, slug))?.slug ?? null;
    for (const page of await this.written()) {
      if (!page.texts.some(({ path }) => path === slug)) continue;
      const [own] = summarize(page, locale, this.locales);
      if (own) return own.slug;
    }
    return null;
  }

  /**
   * Get the version of the cookie policy, which every choice is recorded with.
   *
   * @param locale The language.
   * @returns The version.
   * @throws {Error} If the page has none.
   */
  async policyVersion(locale: string): Promise<string> {
    const version = (await this.withRole(locale, "cookies"))?.version;
    if (!version) throw new Error(`The cookie policy (${locale}) needs a "version"`);
    return version;
  }

  /** @returns The published pages of the admin. */
  private async written(): Promise<RawPage[]> {
    const { pages } = await this.backend.call<{ pages: RawPage[] }>("/store/moduler/pages", {
      cacheTag: PAGES_TAG,
    });
    return pages;
  }

  /** @param file A file of the store. @returns What lists show of it. */
  private describeFile(file: FilePage): PageSummary {
    const { locale, slug, title, description, kind, category, products, footer } = file;
    const sameSlug = this.locales.filter((other) =>
      this.files.list(other).some((page) => page.slug === slug),
    );
    return {
      id: null,
      locale,
      slug,
      title,
      description,
      kind,
      role: isRole(slug) ? slug : null,
      tags: [],
      hero: null,
      category: category ?? null,
      products,
      footer,
      version: file.version ?? null,
      publishedAt: null,
      updatedAt: file.updated ?? null,
      seo: null,
      paths: Object.fromEntries(sameSlug.map((other) => [other, slug])),
    };
  }
}

/** @param slug An address. @returns Whether it is that of a page the store needs. */
function isRole(slug: string): slug is PageRole {
  return (PAGE_ROLES as readonly string[]).includes(slug);
}

/** @param picture A picture. @param locale The language. @returns It in this language. */
function inLanguage({ alt, ...picture }: RawPicture, locale: string): PagePicture {
  return { ...picture, alt: translationFor(alt, locale) ?? "" };
}

/**
 * Describe a page of the admin in a language.
 *
 * @param page The page.
 * @param locale The language.
 * @param locales The languages of the store.
 * @returns The page alone in a list; an empty list when it is not written in this language.
 */
function summarize(page: RawPage, locale: string, locales: readonly string[]): PageSummary[] {
  const texts = Object.fromEntries(page.texts.map((text) => [text.locale, text]));
  const text = translationFor(texts, locale);
  if (!text) return [];
  const { type, id, role, tags, hero, published_at } = page;
  return [
    {
      id,
      locale,
      slug: text.path,
      title: text.title,
      description: text.description,
      kind: KINDS[type],
      role,
      tags,
      hero: hero && inLanguage(hero, locale),
      category: null,
      products: [],
      // The articles have a list of their own.
      footer: type !== "BLOG",
      version: text.version,
      publishedAt: published_at,
      updatedAt: text.updated_at,
      seo: text.seo,
      paths: Object.fromEntries(
        locales.flatMap((other) => {
          const path = translationFor(texts, other)?.path;
          return path ? [[other, path]] : [];
        }),
      ),
    },
  ];
}

/** The address of the list of articles. */
export const BLOG = `/${BLOG_PATH}`;
