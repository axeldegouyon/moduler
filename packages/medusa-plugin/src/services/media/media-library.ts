import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { cleanPhoto } from "../../lib/photo";
import type MediaModuleService from "../../modules/media/service";
import type { MediaRecord } from "../../modules/media/service";
import type PagesModuleService from "../../modules/pages/service";

/** Wide enough for a picture as large as the screen of a computer. */
const PICTURE = { maxMegabytes: 20, width: 2560 };
const MAX_NAME = 120;

/** A picture, as the storefront shows it. */
export interface Picture {
  url: string;
  width: number;
  height: number;
  /** What it shows, by language. */
  alt: Record<string, string>;
}

/** A page that shows a picture. */
export interface MediaUse {
  page_id: string;
  title: string;
}

/** The pictures that pages choose from. */
export class MediaLibrary {
  /**
   * @param container Medusa's container, whose file storage keeps the files.
   * @param store What is known of each picture.
   * @param pages The pages that show them.
   */
  constructor(
    private readonly container: MedusaContainer,
    private readonly store: MediaModuleService,
    private readonly pages: PagesModuleService,
  ) {}

  /**
   * Add a picture.
   *
   * @param input The name and the content of the file, and who sends it.
   * @returns The picture.
   * @throws {MedusaError} If the file is too large or is not a photo.
   */
  async add(input: { name: string; content: Buffer; operatorId: string }): Promise<MediaRecord> {
    const { content, width, height } = await cleanPhoto(input.content, PICTURE);
    const files = this.container.resolve(Modules.FILE);
    const file = await files.createFiles({
      filename: "picture.webp",
      mimeType: "image/webp",
      content: content.toString("base64"),
      access: "public",
    });
    try {
      const created = await this.store.createMediaFiles({
        file_key: file.id,
        url: file.url,
        name: input.name.slice(0, MAX_NAME),
        width,
        height,
        size: content.length,
        uploaded_by: input.operatorId,
      });
      return await this.store.retrieveMediaFile(created.id, { relations: ["texts"] });
    } catch (error) {
      await files.deleteFiles(file.id);
      throw error;
    }
  }

  /**
   * Find where pictures are shown.
   *
   * @param ids The pictures.
   * @returns The pages, by picture.
   */
  async usesOf(ids: string[]): Promise<Map<string, MediaUse[]>> {
    const uses = new Map<string, MediaUse[]>();
    if (ids.length === 0) return uses;
    const rows = await this.pages.listPageMedias(
      { media_id: ids },
      { relations: ["page", "page.texts"], take: null as never },
    );
    for (const { media_id, page } of rows) {
      const use = { page_id: page.id, title: page.texts[0]?.title ?? page.id };
      uses.set(media_id, [...(uses.get(media_id) ?? []), use]);
    }
    return uses;
  }

  /**
   * Delete a picture and its file.
   *
   * @param id The picture.
   * @throws {MedusaError} If a page still shows it; the message names the pages.
   */
  async remove(id: string): Promise<void> {
    const { file_key } = await this.store.retrieveMediaFile(id);
    const uses = (await this.usesOf([id])).get(id) ?? [];
    if (uses.length > 0) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `Still shown by ${uses.map(({ title }) => `"${title}"`).join(", ")}`,
      );
    }
    await this.store.deleteMediaFiles(id);
    await this.container.resolve(Modules.FILE).deleteFiles(file_key);
  }

  /**
   * Read pictures for the storefront.
   *
   * @param ids The pictures.
   * @returns Those that exist, by id.
   */
  async pictures(ids: string[]): Promise<Record<string, Picture>> {
    if (ids.length === 0) return {};
    const rows = await this.store.listMediaFiles(
      { id: ids },
      { relations: ["texts"], take: null as never },
    );
    return Object.fromEntries(
      rows.map(({ id, url, width, height, texts }) => [
        id,
        {
          url,
          width,
          height,
          alt: Object.fromEntries(texts.map(({ locale, alt }) => [locale, alt])),
        },
      ]),
    );
  }
}
