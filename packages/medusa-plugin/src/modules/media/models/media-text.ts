import { model } from "@medusajs/framework/utils";
import { MediaFile } from "./media-file";

/** What a picture shows, in one language, for those who cannot see it. */
export const MediaText = model
  .define("media_text", {
    id: model.id({ prefix: "mediatxt" }).primaryKey(),
    media: model.belongsTo(() => MediaFile, { mappedBy: "texts" }),
    locale: model.text(),
    alt: model.text(),
  })
  .indexes([{ on: ["media_id", "locale"], unique: true }]);
