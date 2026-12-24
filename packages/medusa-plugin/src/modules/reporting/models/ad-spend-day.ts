import { model } from "@medusajs/framework/utils";

export const AD_CHANNELS = ["meta", "google", "tiktok", "other"] as const;

/** The advertising spend of one channel for a day. */
export const AdSpendDay = model
  .define("ad_spend_day", {
    id: model.id({ prefix: "adspend" }).primaryKey(),
    day: model.text(),
    channel: model.enum([...AD_CHANNELS]),
    amount: model.bigNumber(),
    currency_code: model.text(),
    source: model.enum(["manual", "csv", "api"]),
  })
  .indexes([{ on: ["day", "channel"], unique: true }]);
