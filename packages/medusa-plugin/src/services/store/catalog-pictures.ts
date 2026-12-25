import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename, extname, resolve, sep } from "node:path";
import { uploadFilesWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";

const TYPES: Readonly<Record<string, string>> = {
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

/** The address each uploaded picture has, by the digest of its content. */
export type UploadedPictures = Readonly<Record<string, string>>;

/** Uploads the pictures that a catalog gives as files. */
export class CatalogPictures {
  /** @param container Medusa's container. @param folder The folder of the catalog. */
  constructor(
    private readonly container: MedusaContainer,
    private readonly folder: string,
  ) {}

  /**
   * Find the address of each picture of a product, uploading those that are new.
   *
   * @param images Addresses, or paths inside the catalog's folder.
   * @param known The pictures this product already uploaded.
   * @returns The addresses in the same order, and the uploads to remember.
   * @throws {MedusaError} If a file is missing or outside the folder.
   */
  async publish(
    images: readonly string[],
    known: UploadedPictures = {},
  ): Promise<{ urls: string[]; uploaded: UploadedPictures }> {
    const urls: string[] = [];
    const uploaded: Record<string, string> = {};
    for (const image of images) {
      if (URL.canParse(image)) {
        urls.push(image);
        continue;
      }
      const content = await this.read(image);
      const digest = createHash("sha256").update(content).digest("hex");
      const url = known[digest] ?? uploaded[digest] ?? (await this.upload(image, content));
      uploaded[digest] = url;
      urls.push(url);
    }
    return { urls, uploaded };
  }

  /** @param image A path. @returns The file. @throws {MedusaError} If it cannot be read. */
  private async read(image: string): Promise<Buffer> {
    const root = resolve(this.folder);
    const path = resolve(root, image);
    try {
      if (!path.startsWith(root + sep)) throw new Error("outside the folder");
      return await readFile(path);
    } catch {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `The picture ${image} is not next to the catalog`,
      );
    }
  }

  /** @param image Its path. @param content The file. @returns Its public address. */
  private async upload(image: string, content: Buffer): Promise<string> {
    const { result } = await uploadFilesWorkflow(this.container).run({
      input: {
        files: [
          {
            filename: basename(image),
            mimeType: TYPES[extname(image).toLowerCase()]!,
            content: content.toString("base64"),
            access: "public",
          },
        ],
      },
    });
    return result[0].url;
  }
}
