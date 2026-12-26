import { model } from "@medusajs/framework/utils";

/** A change made in the admin, or one that was refused. A row is never changed. */
export const AuditLog = model
  .define("audit_log", {
    id: model.id({ prefix: "audit" }).primaryKey(),
    actor_type: model.enum(["user", "api-key", "system"]),
    actor_id: model.text().nullable(),
    /** The email at the time: the account may be gone when the log is read. */
    actor_email: model.text().searchable().nullable(),
    /** What was done, such as `products.update`. */
    action: model.text().searchable(),
    /** What it was done to. */
    resource_id: model.text().searchable().nullable(),
    /** The names of what changed, with the values only when they are about nobody. */
    changes: model.json(),
    outcome: model.enum(["DONE", "REFUSED", "FAILED"]),
    occurred_at: model.dateTime(),
  })
  .indexes([{ on: ["occurred_at"] }, { on: ["actor_id", "occurred_at"] }]);
