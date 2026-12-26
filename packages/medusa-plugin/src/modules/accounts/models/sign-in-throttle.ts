import { model } from "@medusajs/framework/utils";

/** The recent failures of one address or one email, which make the next attempts wait. */
export const SignInThrottle = model
  .define("sign_in_throttle", {
    /** What fails and a keyed hash of who, so that the table names nobody. */
    key: model.text().primaryKey(),
    failures: model.number(),
    last_attempt_at: model.dateTime(),
  })
  .indexes([{ on: ["last_attempt_at"] }]);
