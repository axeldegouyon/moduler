import type { Context, InferTypeOf } from "@medusajs/framework/types";
import {
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import { hashToken, randomToken } from "../../lib/crypto";
import { sql } from "../../lib/sql";
import { Review, ReviewInvite, ReviewPhoto } from "./models";

export type ReviewRecord = InferTypeOf<typeof Review>;

export const MAX_REVIEW_PHOTOS = 3;

export interface ReviewInput {
  orderLineItemId: string;
  productId: string;
  rating: number;
  title?: string;
  body: string;
  displayName: string;
  locale: string;
  publishConsent: boolean;
  photos: { fileKey: string; url: string }[];
}

/** Review invitations, reviews and moderation. */
export default class ReviewsModuleService extends MedusaService({
  Review,
  ReviewInvite,
  ReviewPhoto,
}) {
  /**
   * Issue the review link of a delivered order. An unused link is replaced, because only
   * its hash is stored.
   *
   * @param orderId The order.
   * @param validDays How long the link works.
   * @param sharedContext Medusa's transaction context.
   * @returns The token of the link, or null when the order was already reviewed.
   */
  @InjectTransactionManager()
  async issueInvite(
    orderId: string,
    validDays: number,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<string | null> {
    const token = randomToken();
    const values = {
      token_hash: hashToken(token),
      expires_at: new Date(Date.now() + validDays * 86_400_000),
    };
    const [existing] = await this.listReviewInvites({ order_id: orderId }, {}, sharedContext);
    if (existing?.used_at) return null;
    if (existing) await this.updateReviewInvites({ id: existing.id, ...values }, sharedContext);
    else await this.createReviewInvites({ order_id: orderId, ...values }, sharedContext);
    return token;
  }

  /**
   * Find the order a review link belongs to.
   *
   * @param token The token of the link.
   * @param sharedContext Medusa's context.
   * @returns The order id, or null when the link is unknown, used or expired.
   */
  @InjectManager()
  async findInvitedOrder(
    token: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<string | null> {
    const [invite] = await this.listReviewInvites(
      { token_hash: hashToken(token), used_at: null, expires_at: { $gt: new Date() } },
      {},
      sharedContext,
    );
    return invite?.order_id ?? null;
  }

  /**
   * Store the reviews of an order and use up its link.
   *
   * @param token The token of the link.
   * @param reviews One review per order line; the caller checks they belong to the order.
   * @param sharedContext Medusa's transaction context.
   * @throws {MedusaError} If the link is not valid or a review has too many photos.
   */
  @InjectTransactionManager()
  async submitReviews(
    token: string,
    reviews: ReviewInput[],
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    if (reviews.length === 0 || reviews.some((r) => r.photos.length > MAX_REVIEW_PHOTOS)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Send at least one review, with up to ${MAX_REVIEW_PHOTOS} photos each`,
      );
    }
    const used = await sql<unknown[]>(
      sharedContext,
      `update review_invite set used_at = now(), updated_at = now()
       where token_hash = ? and used_at is null and expires_at > now() and deleted_at is null
       returning id`,
      [hashToken(token)],
    );
    if (used.length === 0) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This review link is not valid");
    }
    const created = await this.createReviews(
      reviews.map((review) => ({
        order_line_item_id: review.orderLineItemId,
        product_id: review.productId,
        rating: review.rating,
        title: review.title ?? null,
        body: review.body,
        display_name: review.displayName,
        locale: review.locale,
        publish_consent: review.publishConsent,
      })),
      sharedContext,
    );
    const idByLine = new Map(created.map((review) => [review.order_line_item_id, review.id]));
    const photos = reviews.flatMap((review) =>
      review.photos.map((photo, index) => ({
        review_id: idByLine.get(review.orderLineItemId)!,
        file_key: photo.fileKey,
        url: photo.url,
        position: index + 1,
      })),
    );
    if (photos.length > 0) await this.createReviewPhotos(photos, sharedContext);
  }

  /**
   * Publish or reject a review.
   *
   * @param reviewId The review.
   * @param decision The operator's decision.
   * @param operatorId Who decided.
   * @throws {MedusaError} If the customer did not agree to publication.
   */
  async moderate(
    reviewId: string,
    decision: "PUBLISHED" | "REJECTED",
    operatorId: string,
  ): Promise<void> {
    const review = await this.retrieveReview(reviewId);
    if (decision === "PUBLISHED" && !review.publish_consent) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The customer did not agree to the publication of this review",
      );
    }
    await this.updateReviews({
      id: reviewId,
      status: decision,
      moderated_by: operatorId,
      moderated_at: new Date(),
    });
  }

  /**
   * List the published reviews of a product, those with photos first.
   *
   * @param productId The product.
   * @param page How many reviews to skip and return.
   * @param sharedContext Medusa's context.
   * @returns The reviews, their count and their average rating.
   */
  @InjectManager()
  async listPublished(
    productId: string,
    page: { skip: number; take: number },
    @MedusaContext() sharedContext: Context = {},
  ): Promise<{ reviews: ReviewRecord[]; count: number; average: number | null }> {
    const [summary] = await sql<{ count: string; average: string | null }[]>(
      { ...sharedContext, transactionManager: sharedContext.manager },
      `select count(*) as count, round(avg(rating), 2) as average from review
       where product_id = ? and status = 'PUBLISHED' and deleted_at is null`,
      [productId],
    );
    const ids = await sql<{ id: string }[]>(
      { ...sharedContext, transactionManager: sharedContext.manager },
      `select r.id from review r
       where r.product_id = ? and r.status = 'PUBLISHED' and r.deleted_at is null
       order by exists (
         select 1 from review_photo p where p.review_id = r.id and p.deleted_at is null
       ) desc, r.created_at desc, r.id
       limit ? offset ?`,
      [productId, page.take, page.skip],
    );
    const rows = ids.length
      ? await this.listReviews(
          { id: ids.map((row) => row.id) },
          { relations: ["photos"], take: ids.length },
          sharedContext,
        )
      : [];
    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
      reviews: ids.map((row) => byId.get(row.id)!) as ReviewRecord[],
      count: Number(summary.count),
      average: summary.average === null ? null : Number(summary.average),
    };
  }
}
