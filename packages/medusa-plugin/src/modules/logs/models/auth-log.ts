import { model } from "@medusajs/framework/utils";

/** A sign-in, or an attempt that failed. A row is never changed. */
export const AuthLog = model
  .define("auth_log", {
    id: model.id({ prefix: "auth" }).primaryKey(),
    actor_type: model.enum(["user", "customer", "affiliate"]),
    /** The email that was typed, when it is one. */
    email: model.text().searchable().nullable(),
    method: model.enum([
      "PASSWORD",
      "SECOND_FACTOR",
      "EMAIL_LINK",
      "PASSWORD_RESET",
      "PASSWORD_CHANGE",
    ]),
    outcome: model.enum(["SUCCEEDED", "FAILED", "DELAYED"]),
    ip_address: model.text().searchable().nullable(),
    /** The browser, as it describes itself. */
    device: model.text().nullable(),
    occurred_at: model.dateTime(),
  })
  .indexes([{ on: ["occurred_at"] }, { on: ["email", "occurred_at"] }]);
