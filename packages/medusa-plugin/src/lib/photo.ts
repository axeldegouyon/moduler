import { MedusaError } from "@medusajs/framework/utils";
import sharp from "sharp";

const MAX_PIXELS = 40_000_000;
const FORMATS = new Set(["jpeg", "png", "webp", "heif"]);

/** What a photo may weigh, and how wide it is kept. */
export interface PhotoLimits {
  maxMegabytes: number;
  width: number;
}

/** A photo that is safe to show. */
export interface CleanPhoto {
  /** A WebP image. */
  content: Buffer;
  width: number;
  height: number;
}

/**
 * Re-encode a photo, which drops its EXIF and GPS data and anything hidden in the file.
 *
 * @param input The uploaded file.
 * @param limits What it may weigh, and its longest side.
 * @returns The photo.
 * @throws {MedusaError} If the file is too large or is not a photo.
 */
export async function cleanPhoto(input: Buffer, limits: PhotoLimits): Promise<CleanPhoto> {
  const { maxMegabytes, width } = limits;
  const refuse = () =>
    new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Send a JPEG, PNG or WebP photo under ${maxMegabytes} MB`,
    );
  if (input.length === 0 || input.length > maxMegabytes * 1024 * 1024) throw refuse();
  try {
    const image = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" });
    const { format } = await image.metadata();
    if (!format || !FORMATS.has(format)) throw refuse();
    const { data, info } = await image
      .rotate()
      .resize({ width, height: width, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    return { content: data, width: info.width, height: info.height };
  } catch {
    throw refuse();
  }
}
