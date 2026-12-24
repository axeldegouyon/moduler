import { model } from "@medusajs/framework/utils";

/** The safety information of one product, required by EU Regulation 2023/988 (GPSR). */
export const ProductSafetyInfo = model.define("product_safety_info", {
  id: model.id({ prefix: "psafe" }).primaryKey(),
  product_id: model.text().unique(),
  manufacturer_name: model.text(),
  manufacturer_address: model.text(),
  manufacturer_country: model.text(),
  responsible_person_name: model.text().nullable(),
  responsible_person_address: model.text().nullable(),
  product_identifier: model.text(),
  warnings: model.json(),
  verified_by: model.text(),
  verified_at: model.dateTime(),
});
