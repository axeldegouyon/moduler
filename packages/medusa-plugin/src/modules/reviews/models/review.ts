import { model } from "@medusajs/framework/utils";
import { ReviewPhoto } from "./review-photo";

/** A customer's review of one order line. */
export const Review = model
  .define("review", {
    id: model.id({ prefix: "review" }).primaryKey(),
    order_line_item_id: model.text().unique(),
    product_id: model.text(),
    rating: model.number(),
    title: model.text().nullable(),
    body: model.text(),
    display_name: model.text(),
    locale: model.text(),
    publish_consent: model.boolean(),
    status: model.enum(["PENDING", "PUBLISHED", "REJECTED"]).default("PENDING"),
    moderated_by: model.text().nullable(),
    moderated_at: model.dateTime().nullable(),
    photos: model.hasMany(() => ReviewPhoto, { mappedBy: "review" }),
  })
  .cascades({ delete: ["photos"] })
  .indexes([{ on: ["product_id", "status"] }])
  .checks([
    { name: "review_rating_range", expression: (columns) => `${columns.rating} between 1 and 5` },
  ]);
