import { batchTranslationsWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { type CatalogSeed, translationFor } from "@modulerjs/config";
import type { KnownProduct } from "./catalog-import";

/** The texts of one record in one language, as Medusa stores them. */
interface Translation {
  reference:
    "product" | "product_variant" | "product_option" | "product_option_value" | "product_category";
  reference_id: string;
  locale_code: string;
  translations: Record<string, string>;
}

/** Saves the texts of the catalog in the other languages of the store. */
export class CatalogTranslations {
  /**
   * @param container Medusa's container.
   * @param store The languages of the store, and the one the catalog is written in.
   * @param words The words that many products share.
   */
  constructor(
    private readonly container: MedusaContainer,
    private readonly store: { locales: readonly string[]; defaultLocale: string },
    private readonly words: CatalogSeed["words"],
  ) {}

  /**
   * Save the texts of the categories.
   *
   * @param categories The seed categories.
   * @param ids Their ids in Medusa, by handle.
   */
  async saveCategories(
    categories: CatalogSeed["categories"],
    ids: ReadonlyMap<string, string>,
  ): Promise<void> {
    await this.save(
      categories.flatMap(({ handle, translations }) =>
        this.each("product_category", ids.get(handle)!, (locale) =>
          translationFor(translations, locale),
        ),
      ),
    );
  }

  /**
   * Save the texts of a product, its variants and its options.
   *
   * @param product The seed product.
   * @param saved The product in Medusa.
   */
  async saveProduct(product: CatalogSeed["products"][number], saved: KnownProduct): Promise<void> {
    const word = (locale: string, text: string) => translationFor(this.words, locale)?.[text];
    await this.save([
      ...this.each("product", saved.id, (locale) => {
        const { title, subtitle, description } = translationFor(product.translations, locale) ?? {};
        return { title, subtitle, description };
      }),
      ...saved.variants.flatMap(({ id, title }) =>
        this.each("product_variant", id, (locale) => ({ title: word(locale, title) })),
      ),
      ...saved.options.flatMap((option) => [
        ...this.each("product_option", option.id, (locale) => ({
          title: word(locale, option.title),
        })),
        ...option.values.flatMap(({ id, value }) =>
          this.each("product_option_value", id, (locale) => ({ value: word(locale, value) })),
        ),
      ]),
    ]);
  }

  /**
   * Read the texts of a record in each language but the main one.
   *
   * @param reference The kind of record.
   * @param id The record.
   * @param read Gives its texts in a language.
   * @returns One translation per language that has at least one text.
   */
  private each(
    reference: Translation["reference"],
    id: string,
    read: (locale: string) => Record<string, string | undefined> | undefined,
  ): Translation[] {
    return this.store.locales.flatMap((locale) => {
      if (locale === this.store.defaultLocale) return [];
      const texts = Object.entries(read(locale) ?? {}).flatMap(([field, text]) =>
        text ? [[field, text] as const] : [],
      );
      if (texts.length === 0) return [];
      return [
        {
          reference,
          reference_id: id,
          locale_code: locale,
          translations: Object.fromEntries(texts),
        },
      ];
    });
  }

  /** @param wanted Translations. Creates those that are missing and updates those that differ. */
  private async save(wanted: Translation[]): Promise<void> {
    if (wanted.length === 0) return;
    const known = await this.container
      .resolve(Modules.TRANSLATION)
      .listTranslations({ reference_id: wanted.map((entry) => entry.reference_id) });
    const byKey = new Map(known.map((row) => [`${row.reference_id}|${row.locale_code}`, row]));
    const create: Translation[] = [];
    const update: { id: string; translations: Record<string, string> }[] = [];
    for (const entry of wanted) {
      const saved = byKey.get(`${entry.reference_id}|${entry.locale_code}`);
      if (!saved) {
        create.push(entry);
        continue;
      }
      // What an operator translated in the admin, and the catalog does not have, is kept.
      const translations = { ...saved.translations, ...entry.translations } as Record<
        string,
        string
      >;
      const isSame = Object.entries(translations).every(
        ([field, text]) => saved.translations[field] === text,
      );
      if (!isSame) update.push({ id: saved.id, translations });
    }
    if (create.length + update.length === 0) return;
    await batchTranslationsWorkflow(this.container).run({ input: { create, update, delete: [] } });
  }
}
