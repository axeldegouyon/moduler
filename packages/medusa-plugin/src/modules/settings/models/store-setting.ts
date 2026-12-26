import { model } from "@medusajs/framework/utils";

/** The value of one setting. There is a row for each one, also when it is the default. */
export const StoreSetting = model.define("store_setting", {
  /** Its path, such as `returns.windowDays`. */
  key: model.text().primaryKey(),
  /** Null when an optional setting has no value. */
  value: model.json().nullable(),
  /** The operator who last changed it; null for the values written by a deployment. */
  updated_by: model.text().nullable(),
});
