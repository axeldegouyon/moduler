import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import sharp from "sharp";
import type ReviewsModuleService from "../../modules/reviews/service";
import { MAX_REVIEW_PHOTOS } from "../../modules/reviews/service";
import type { OrderReader } from "../store/order-reader";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;
const PHOTO_WIDTH = 1200;
const FORMATS = new Set(["jpeg", "png", "webp", "heif"]);

export interface SubmittedReview {
  line_id: string;
  rating: number;
  title?: string;
  body: string;
  display_name: string;
  publish_consent: boolean;
  /** Photos in base64. */
  photos: string[];
}

/**
 * Re-encode a photo, which drops its EXIF and GPS data and anything hidden in the file.
 *
 * @param input The uploaded file.
 * @returns A WebP image.
 * @throws {MedusaError} If the file is too large or is not a photo.
 */
export async function cleanPhoto(input: Buffer): Promise<Buffer> {
  const refuse = () =>
    new MedusaError(MedusaError.Types.INVALID_DATA, "Send a JPEG, PNG or WebP photo under 8 MB");
  if (input.length === 0 || input.length > MAX_PHOTO_BYTES) throw refuse();
  try {
    const image = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" });
    const { format } = await image.metadata();
    if (!format || !FORMATS.has(format)) throw refuse();
    return await image
      .rotate()
      .resize({ width: PHOTO_WIDTH, height: PHOTO_WIDTH, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw refuse();
  }
}

/** Receives reviews from the customers of delivered orders. */
export class ReviewDesk {
  /**
   * @param container Medusa's container.
   * @param reviews The reviews.
   * @param orders Reads the orders.
   */
  constructor(
    private readonly container: MedusaContainer,
    private readonly reviews: ReviewsModuleService,
    private readonly orders: OrderReader,
  ) {}

  /**
   * List what a review link lets its holder review.
   *
   * @param token The token of the link.
   * @returns The purchased lines, or null when the link is not valid.
   */
  async open(token: string): Promise<{ id: string; title: string }[] | null> {
    const orderId = await this.reviews.findInvitedOrder(token);
    const order = orderId && (await this.orders.read(orderId));
    return order ? order.lines.map(({ id, title }) => ({ id, title })) : null;
  }

  /**
   * Store reviews until an operator moderates them.
   *
   * @param token The token of the link.
   * @param locale The language of the reviews.
   * @param submitted One review per line.
   * @throws {MedusaError} If the link, a line or a photo is not valid.
   */
  async submit(token: string, locale: string, submitted: SubmittedReview[]): Promise<void> {
    const orderId = await this.reviews.findInvitedOrder(token);
    const order = orderId && (await this.orders.read(orderId));
    if (!order) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This review link is not valid");
    }
    const lines = new Map(order.lines.map((line) => [line.id, line.productId]));
    const seen = new Set(submitted.map((review) => review.line_id));
    if (seen.size !== submitted.length || submitted.some((review) => !lines.has(review.line_id))) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Review each product of the order once",
      );
    }
    if (submitted.some((review) => review.photos.length > MAX_REVIEW_PHOTOS)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Send up to ${MAX_REVIEW_PHOTOS} photos per review`,
      );
    }
    const prepared = [];
    for (const review of submitted) {
      const photos = await Promise.all(
        review.photos.map((photo) => cleanPhoto(Buffer.from(photo, "base64"))),
      );
      prepared.push({ review, photos });
    }
    const files = this.container.resolve(Modules.FILE);
    const uploaded: string[] = [];
    try {
      const reviews = [];
      for (const { review, photos } of prepared) {
        const stored = await Promise.all(
          photos.map((content) =>
            files.createFiles({
              filename: "review.webp",
              mimeType: "image/webp",
              content: content.toString("base64"),
              access: "public",
            }),
          ),
        );
        uploaded.push(...stored.map((file) => file.id));
        reviews.push({
          orderLineItemId: review.line_id,
          productId: lines.get(review.line_id)!,
          rating: review.rating,
          title: review.title,
          body: review.body,
          displayName: review.display_name,
          locale,
          publishConsent: review.publish_consent,
          photos: stored.map((file) => ({ fileKey: file.id, url: file.url })),
        });
      }
      await this.reviews.submitReviews(token, reviews);
    } catch (error) {
      if (uploaded.length > 0) await files.deleteFiles(uploaded);
      throw error;
    }
  }

  /**
   * Delete reviews and their photos.
   *
   * @param reviewIds The reviews.
   */
  async remove(reviewIds: string[]): Promise<void> {
    if (reviewIds.length === 0) return;
    const photos = await this.reviews.listReviewPhotos({ review_id: reviewIds });
    if (photos.length > 0) {
      await this.container.resolve(Modules.FILE).deleteFiles(photos.map((photo) => photo.file_key));
    }
    await this.reviews.deleteReviews(reviewIds);
  }
}
