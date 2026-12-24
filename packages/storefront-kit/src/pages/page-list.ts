import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

/** Pages the law or the kit needs, in every language. */
export const REQUIRED_PAGES = [
  "terms",
  "privacy",
  "shipping",
  "returns",
  "legal-notice",
  "contact",
  "cookies",
] as const;

const GUIDE_KINDS = ["guide", "comparison", "listicle", "advertorial"] as const;

const frontMatterSchema = z
  .strictObject({
    title: z.string().min(1).max(120),
    description: z.string().min(1).max(200),
    kind: z.enum(["page", "legal", ...GUIDE_KINDS]).default("page"),
    /** The one query the page answers. */
    keyword: z.string().min(1).optional(),
    /** Handle of the category the page belongs to. */
    category: z.string().min(1).optional(),
    /** Handles of the products the page recommends. */
    products: z.array(z.string().min(1)).default([]),
    /** Whether the footer links to the page. */
    footer: z.boolean().default(false),
    /** The version visitors agree to, for the privacy and cookie policies. */
    version: z.coerce.string().optional(),
    updated: z.iso.date().optional(),
  })
  .refine((page) => !isGuide(page.kind) || (page.category && page.products.length > 0), {
    message: "a guide needs a category and at least one product",
  });

export interface Page extends z.output<typeof frontMatterSchema> {
  locale: string;
  /** The page's path in its language, for example `guides/how-to-choose`. */
  slug: string;
  /** The content, without its front matter. */
  source: string;
}

/** @param kind The kind of a page. @returns Whether it helps to choose a product. */
export function isGuide(kind: string): boolean {
  return (GUIDE_KINDS as readonly string[]).includes(kind);
}

/** The store's MDX files, in one directory per language: `content/en/terms.mdx`. */
export class PageList {
  #pages: Page[] | undefined;

  /**
   * @param directory The content directory.
   * @param locales The store's locales. `fr-BE` uses the pages of `fr` it has no version of.
   * @param isCached Whether files are read only once, as in production.
   */
  constructor(
    private readonly directory: string,
    private readonly locales: readonly string[],
    private readonly isCached = process.env.NODE_ENV === "production",
  ) {}

  /**
   * List the pages of a locale.
   *
   * @param locale The locale.
   * @returns Its pages, by address.
   * @throws {Error} If the front matter of a page is wrong.
   */
  list(locale: string): Page[] {
    if (!this.isCached || !this.#pages)
      this.#pages = this.locales.flatMap((name) => this.read(name));
    return this.#pages.filter((page) => page.locale === locale);
  }

  /** @param locale The locale. @param slug The page's path. @returns The page, or null. */
  find(locale: string, slug: string): Page | null {
    return this.list(locale).find((page) => page.slug === slug) ?? null;
  }

  /**
   * Get the version of the cookie policy, which every choice is recorded with.
   *
   * @param locale The locale.
   * @returns The version written in the page.
   * @throws {Error} If the page has none.
   */
  policyVersion(locale: string): string {
    const version = this.find(locale, "cookies")?.version;
    if (!version) throw new Error(`The cookie policy (${locale}) needs a "version"`);
    return version;
  }

  /**
   * Check the content before a build.
   *
   * @returns Warnings, which do not stop the build.
   * @throws {Error} If a required page is missing or a page is wrong.
   */
  check(): string[] {
    const problems: string[] = [];
    const warnings: string[] = [];
    for (const locale of this.locales) {
      const pages = this.list(locale);
      const slugs = new Set(pages.map((page) => page.slug));
      for (const slug of REQUIRED_PAGES) {
        if (!slugs.has(slug)) problems.push(`${locale}: the page "${slug}" is missing`);
      }
      if (slugs.has("cookies") && !this.find(locale, "cookies")!.version) {
        problems.push(`${locale}: the page "cookies" needs a "version"`);
      }
      const keywords = new Map<string, string>();
      for (const { keyword, slug } of pages) {
        if (!keyword) continue;
        const key = keyword.trim().toLowerCase();
        const other = keywords.get(key);
        if (other) warnings.push(`${locale}: "${other}" and "${slug}" both target "${key}"`);
        keywords.set(key, slug);
      }
    }
    if (problems.length > 0)
      throw new Error(`The content is not complete:\n${problems.join("\n")}`);
    return warnings;
  }

  /** Read the pages of a locale, and those of its language that it does not replace. */
  private read(locale: string): Page[] {
    const pages = new Map<string, Page>();
    for (const name of new Set([locale.split("-")[0]!, locale])) {
      const root = join(this.directory, name);
      if (!existsSync(root)) continue;
      for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
        if (!file.endsWith(".mdx")) continue;
        const slug = relative(root, join(root, file)).slice(0, -4).split(sep).join("/");
        pages.set(slug, parsePage(readFileSync(join(root, file), "utf8"), locale, slug));
      }
    }
    return [...pages.values()].sort((a, b) => a.slug.localeCompare(b.slug));
  }
}

/**
 * Read a page.
 *
 * @param text The file's text.
 * @param locale Its locale.
 * @param slug Its path.
 * @returns The page.
 * @throws {Error} If its front matter is missing or wrong.
 */
export function parsePage(text: string, locale: string, slug: string): Page {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${locale}/${slug}.mdx has no front matter`);
  const result = frontMatterSchema.safeParse(parse(match[1]!));
  if (!result.success) {
    throw new Error(`${locale}/${slug}.mdx: ${z.prettifyError(result.error)}`);
  }
  return { ...result.data, locale, slug, source: match[2]! };
}
