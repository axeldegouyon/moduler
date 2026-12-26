import { model } from "@medusajs/framework/utils";

/** What search engines show of a product or a category, when it is not its own title and text. */
export const SeoText = model
  .define("seo_text", {
    id: model.id({ prefix: "seo" }).primaryKey(),
    kind: model.enum(["PRODUCT", "CATEGORY"]),
    entity_id: model.text(),
    locale: model.text(),
    title: model.text().nullable(),
    description: model.text().nullable(),
  })
  .indexes([{ on: ["kind", "entity_id", "locale"], unique: true }]);
