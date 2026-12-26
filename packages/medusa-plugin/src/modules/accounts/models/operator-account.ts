import { model } from "@medusajs/framework/utils";

/** What an operator may do. Medusa keeps their name, their email and their password. */
export const OperatorAccount = model.define("operator_account", {
  id: model.id({ prefix: "opacc" }).primaryKey(),
  /** In lower case; it links an invitation to the user it creates. */
  email: model.text().unique(),
  /** Medusa's user; null until the invitation is accepted. */
  user_id: model.text().unique().nullable(),
  role: model.enum(["OWNER", "MANAGER", "SUPPORT"]),
  phone: model.text().nullable(),
  /** The operator who last changed the row; null for a deployment. */
  updated_by: model.text().nullable(),
});
