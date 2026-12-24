import { model } from "@medusajs/framework/utils";
import { Review } from "./review";

/** A photo attached to a review, already re-encoded without metadata. */
export const ReviewPhoto = model
  .define("review_photo", {
    id: model.id({ prefix: "rvphoto" }).primaryKey(),
    review: model.belongsTo(() => Review, { mappedBy: "photos" }),
    file_key: model.text(),
    url: model.text(),
    position: model.number(),
  })
  .indexes([{ on: ["review_id", "position"], unique: true }]);
