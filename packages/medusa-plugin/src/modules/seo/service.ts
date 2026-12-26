import type { Context, InferTypeOf } from "@medusajs/framework/types";
import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import { translationFor } from "@modulerjs/config";
import { lockKey } from "../../lib/sql";
import { SeoText } from "./models";

export type SeoKind = InferTypeOf<typeof SeoText>["kind"];

/** A title and a description for search engines. */
export interface Seo {
  title: string | null;
  description: string | null;
}

/** The titles and descriptions for search engines, by product or category and by language. */
export default class SeoModuleService extends MedusaService({ SeoText }) {
  /**
   * Replace the texts of a product or a category.
   *
   * @param kind Which of them it is.
   * @param entityId Its id.
   * @param texts Its texts by language; a language without any has none.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async replace(
    kind: SeoKind,
    entityId: string,
    texts: Readonly<Record<string, Seo>>,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    await lockKey(sharedContext, `seo:${entityId}`);
    await this.deleteSeoTexts({ kind, entity_id: entityId }, sharedContext);
    const rows = Object.entries(texts).filter(([, text]) => text.title || text.description);
    if (rows.length === 0) return;
    await this.createSeoTexts(
      rows.map(([locale, { title, description }]) => ({
        kind,
        entity_id: entityId,
        locale,
        title,
        description,
      })),
      sharedContext,
    );
  }

  /**
   * Read the texts of products or categories in a language.
   *
   * @param kind Which of them they are.
   * @param locale The language. `fr-BE` falls back on `fr`.
   * @param entityIds The records; all of them by default.
   * @returns The texts, by id. A record without texts is not there.
   */
  async read(kind: SeoKind, locale: string, entityIds?: string[]): Promise<Record<string, Seo>> {
    const rows = await this.listSeoTexts(
      {
        kind,
        locale: [locale, locale.split("-")[0]!],
        ...(entityIds && { entity_id: entityIds }),
      },
      { take: null as never },
    );
    const byEntity: Record<string, Record<string, Seo>> = {};
    for (const { entity_id, locale: language, title, description } of rows) {
      (byEntity[entity_id] ??= {})[language] = { title, description };
    }
    return Object.fromEntries(
      Object.entries(byEntity).map(([id, texts]) => [id, translationFor(texts, locale)!]),
    );
  }

  /**
   * Delete the texts of what no longer exists.
   *
   * @param kind What it was.
   * @param entityIds The records.
   */
  async forget(kind: SeoKind, entityIds: string[]): Promise<void> {
    if (entityIds.length > 0) await this.deleteSeoTexts({ kind, entity_id: entityIds });
  }
}
