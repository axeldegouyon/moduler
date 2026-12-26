import { MedusaError } from "@medusajs/framework/utils";
import {
  BLOG_PATH,
  isPagePath,
  mediaInPage,
  PAGE_ROLES,
  pathFromTitle,
  type StoreConfig,
  translationFor,
  unknownPageSettings,
} from "@modulerjs/config";
import type PagesModuleService from "../../modules/pages/service";
import type { PageInput, PageRecord, PageTextInput } from "../../modules/pages/service";
import type RedirectsModuleService from "../../modules/redirects/service";
import type { MediaLibrary, Picture } from "../media/media-library";
import type { StorefrontCache } from "../store/storefront-cache";

const EVERY = { relations: ["texts"], take: null as never };

/** What the page editor sends. An address that is left empty is made from the title. */
export type PageDraft = Omit<PageInput, "mediaIds">;

/** A page as the storefront lists it, in every language. */
export interface PublishedPage {
  id: string;
  type: PageRecord["type"];
  role: string | null;
  tags: string[];
  hero: Picture | null;
  published_at: string;
  texts: {
    locale: string;
    path: string;
    title: string;
    description: string;
    seo: { title: string | null; description: string | null };
    version: string;
    updated_at: string;
  }[];
}

interface Dependencies {
  store: PagesModuleService;
  media: Pick<MediaLibrary, "pictures">;
  redirects: RedirectsModuleService;
  storefrontCache: Pick<StorefrontCache, "expirePages">;
  config: Pick<StoreConfig, "locales">;
}

/** Saves the pages of the admin and gives them to the storefront. */
export class Pages {
  /** @param deps The services it relies on. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Create a page, or replace one.
   *
   * @param draft The whole page.
   * @param operatorId Who saves it.
   * @param known The page to replace, and when the operator opened it.
   * @returns The page.
   * @throws {MedusaError} If a text, an address or a picture is not valid; the message says which.
   */
  async save(
    draft: PageDraft,
    operatorId: string,
    known?: { id: string; updatedAt: string },
  ): Promise<PageRecord> {
    const { store, redirects, storefrontCache } = this.deps;
    this.check(draft);
    const texts = Object.fromEntries(
      Object.entries(draft.texts).map(([locale, text]) => [
        locale,
        { ...text, path: addressOf(draft.type, locale, text) },
      ]),
    );
    const mediaIds = await this.picturesOf(draft);
    const id = await store.savePage({ ...draft, texts, mediaIds }, operatorId, known);
    const page = await store.retrievePage(id, { relations: ["texts"] });
    if (page.status === "PUBLISHED") {
      await redirects.record(
        "PAGE",
        page.texts.map(({ locale, path }) => ({ entityId: page.id, locale, path })),
      );
    }
    await storefrontCache.expirePages();
    return page;
  }

  /**
   * Delete a page.
   *
   * @param id The page.
   */
  async remove(id: string): Promise<void> {
    const { store, redirects, storefrontCache } = this.deps;
    await store.retrievePage(id, { select: ["id"] });
    await store.deletePages(id);
    await redirects.forget("PAGE", [id]);
    await storefrontCache.expirePages();
  }

  /** @returns Every page that visitors may read, without its content, newest first. */
  async published(): Promise<PublishedPage[]> {
    const { store, media } = this.deps;
    const pages = await store.listPages(
      { status: "PUBLISHED" },
      { ...EVERY, order: { published_at: "DESC" } },
    );
    const heroes = await media.pictures(pages.flatMap((page) => page.hero_media_id ?? []));
    return pages.map(({ id, type, role, tags, hero_media_id, published_at, texts }) => ({
      id,
      type,
      role,
      tags,
      hero: (hero_media_id && heroes[hero_media_id]) || null,
      published_at: published_at!.toISOString(),
      texts: texts.map((text) => ({
        locale: text.locale,
        path: text.path,
        title: text.title,
        description: text.description,
        seo: { title: text.seo_title, description: text.seo_description },
        version: `${text.written_at.toISOString().slice(0, 10)}.${text.version}`,
        updated_at: text.written_at.toISOString(),
      })),
    }));
  }

  /**
   * Read the content of a page that visitors may read.
   *
   * @param id The page.
   * @param locale The language. `fr-BE` falls back on `fr`.
   * @returns Its Markdown and the pictures it shows.
   * @throws {MedusaError} If there is no such page in this language.
   */
  async content(
    id: string,
    locale: string,
  ): Promise<{ content: string; media: Record<string, Picture> }> {
    const { store, media } = this.deps;
    const [page] = await store.listPages({ id, status: "PUBLISHED" }, EVERY);
    const texts = Object.fromEntries(page?.texts.map((row) => [row.locale, row]) ?? []);
    const text = translationFor(texts, locale);
    if (!text) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown page");
    return { content: text.content, media: await media.pictures(mediaInPage(text.content)) };
  }

  /** @param draft A page. @throws {MedusaError} If it cannot be saved as it is. */
  private check({ status, role, texts }: PageDraft): void {
    const refuse = (message: string) => new MedusaError(MedusaError.Types.INVALID_DATA, message);
    const locales = Object.keys(texts);
    if (locales.length === 0) throw refuse("Write the page in one language at least");
    const unknown = locales.filter((locale) => !this.deps.config.locales.includes(locale));
    if (unknown.length > 0) throw refuse(`The store has no language ${unknown.join(", ")}`);
    if (role && !(PAGE_ROLES as readonly string[]).includes(role)) throw refuse("Unknown use");
    // A draft would leave the store without the page that had this use.
    if (role && status !== "PUBLISHED") throw refuse("Publish the page before you choose its use");
    for (const [locale, { content }] of Object.entries(texts)) {
      const [key] = unknownPageSettings(content);
      if (key) throw refuse(`The page (${locale}) names a setting it cannot show: ${key}`);
    }
  }

  /** @param draft A page. @returns Its pictures. @throws {MedusaError} If one does not exist. */
  private async picturesOf({ hero_media_id, texts }: PageDraft): Promise<string[]> {
    const ids = [
      ...new Set([
        ...(hero_media_id ? [hero_media_id] : []),
        ...Object.values(texts).flatMap(({ content }) => mediaInPage(content)),
      ]),
    ];
    const found = await this.deps.media.pictures(ids);
    const missing = ids.filter((id) => !found[id]);
    if (missing.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `The library has no picture ${missing.join(", ")}`,
      );
    }
    return ids;
  }
}

/**
 * Get the address of a page, from its title when the operator chose none.
 *
 * @param type The type of the page: articles are under `/blog`.
 * @param locale Its language, for the message.
 * @param text Its texts.
 * @returns The address without the language.
 * @throws {MedusaError} If it cannot be one.
 */
function addressOf(type: PageInput["type"], locale: string, text: PageTextInput): string {
  const prefix = type === "BLOG" ? `${BLOG_PATH}/` : "";
  const chosen = text.path.replace(new RegExp(`^/?(${BLOG_PATH}/)?`), "");
  const path = chosen || pathFromTitle(text.title);
  if (!path) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Write the address of the page (${locale}): its title has no plain letters`,
    );
  }
  if (!isPagePath(path)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `"${path}" (${locale}) cannot be an address: use small letters, digits and hyphens, and ` +
        "a word that the store does not use itself",
    );
  }
  return `${prefix}${path}`;
}
