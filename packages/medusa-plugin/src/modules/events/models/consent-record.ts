import { model } from "@medusajs/framework/utils";
import { CONSENT_PURPOSES } from "@modulerjs/config";

/** A consent choice for one purpose. Rows are only added, as proof of each choice. */
export const ConsentRecord = model
  .define("consent_record", {
    id: model.id({ prefix: "consent" }).primaryKey(),
    subject_id: model.text(),
    customer_id: model.text().nullable(),
    purpose: model.enum([...CONSENT_PURPOSES]),
    granted: model.boolean(),
    policy_version: model.text(),
    recorded_at: model.dateTime(),
  })
  .indexes([
    { on: ["subject_id", "purpose", "recorded_at"] },
    { on: ["customer_id", "purpose", "recorded_at"], where: "customer_id IS NOT NULL" },
  ]);
