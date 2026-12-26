import type { Context, InferTypeOf } from "@medusajs/framework/types";
import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import { lockKey } from "../../lib/sql";
import { MediaFile, MediaText } from "./models";

export type MediaRecord = InferTypeOf<typeof MediaFile>;

/** The pictures of the store and what they show. */
export default class MediaModuleService extends MedusaService({ MediaFile, MediaText }) {
  /**
   * Replace the alternative texts of a picture.
   *
   * @param mediaId The picture.
   * @param texts The texts, by language; an empty one is not kept.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async describe(
    mediaId: string,
    texts: Readonly<Record<string, string>>,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    await lockKey(sharedContext, `media:${mediaId}`);
    await this.retrieveMediaFile(mediaId, { select: ["id"] }, sharedContext);
    await this.deleteMediaTexts({ media_id: mediaId }, sharedContext);
    const rows = Object.entries(texts).filter(([, alt]) => alt);
    if (rows.length === 0) return;
    await this.createMediaTexts(
      rows.map(([locale, alt]) => ({ media_id: mediaId, locale, alt })),
      sharedContext,
    );
  }
}
