import { model } from "@medusajs/framework/utils";

/** A request to export or erase personal data. */
export const PrivacyRequest = model.define("privacy_request", {
  id: model.id({ prefix: "privreq" }).primaryKey(),
  email_hash: model.text().index(),
  kind: model.enum(["EXPORT", "ERASE"]),
  requested_at: model.dateTime(),
  verified_at: model.dateTime().nullable(),
  completed_at: model.dateTime().nullable(),
});
