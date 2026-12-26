import { model } from "@medusajs/framework/utils";

/** A payment that a customer contests at their bank or at PayPal. */
export const PaymentDispute = model
  .define("payment_dispute", {
    id: model.id({ prefix: "disp" }).primaryKey(),
    provider: model.enum(["STRIPE", "PAYPAL"]),
    /** The provider's id of the dispute. */
    provider_ref: model.text(),
    payment_id: model.text().nullable(),
    /** Null when the payment belongs to no order of the store. */
    order_id: model.text().nullable(),
    amount: model.bigNumber(),
    currency_code: model.text(),
    /** The provider's word for it, such as `fraudulent`. */
    reason: model.text(),
    status: model.enum(["OPEN", "UNDER_REVIEW", "WON", "LOST"]),
    /** Without an answer before then, the dispute is lost. */
    due_by: model.dateTime().nullable(),
    opened_at: model.dateTime(),
    closed_at: model.dateTime().nullable(),
    /** When the provider sent what is stored; an older message changes nothing. */
    reported_at: model.dateTime(),
    /** The operator who recorded the result, when the provider did not. */
    closed_by: model.text().nullable(),
  })
  .indexes([
    { on: ["provider", "provider_ref"], unique: true },
    { on: ["order_id"] },
    { on: ["status", "due_by"] },
  ]);
