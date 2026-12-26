import { model } from "@medusajs/framework/utils";
import { Page } from "./page";

/** A picture that a page shows, so that it is not deleted while the page needs it. */
export const PageMedia = model
  .define("page_media", {
    id: model.id({ prefix: "pagemedia" }).primaryKey(),
    page: model.belongsTo(() => Page, { mappedBy: "media" }),
    media_id: model.text(),
  })
  .indexes([{ on: ["page_id", "media_id"], unique: true }, { on: ["media_id"] }]);
