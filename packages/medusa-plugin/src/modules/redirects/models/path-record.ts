import { model } from "@medusajs/framework/utils";

/**
 * An address that a product, a category or a page has or had. An old one leads to the current one
 * of the same record, however many times it changed.
 */
export const PathRecord = model
  .define("path_record", {
    id: model.id({ prefix: "path" }).primaryKey(),
    kind: model.enum(["PRODUCT", "CATEGORY", "PAGE"]),
    entity_id: model.text(),
    /** Empty when the address is the same in every language. */
    locale: model.text().default(""),
    /** What follows `/products/` or `/categories/`, or the whole address of a page. */
    path: model.text(),
    is_current: model.boolean(),
  })
  .indexes([{ on: ["kind", "locale", "path"], unique: true }, { on: ["kind", "entity_id"] }]);
