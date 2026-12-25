import { createHash } from "node:crypto";
import { subjectIdSchema } from "@modulerjs/config";

/** Key under which a cart, an order or a contact keeps the visitor's pseudonymous id. */
export const SUBJECT_KEY = "moduler_subject_id";

/** Key under which a cart keeps the visitor's browser, once they accept marketing. */
export const USER_AGENT_KEY = "moduler_user_agent";

/**
 * Derive a stable UUID from a seed, for events that must be published once.
 *
 * @param seed What makes the event unique, for example an order id and a step.
 * @returns The UUID.
 */
export function stableUuid(seed: string): string {
  const hex = createHash("sha256").update(seed).digest("hex");
  // Marks the value as a version 8 (custom) UUID.
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Get the pseudonymous id of the visitor behind a record.
 *
 * @param metadata The record's metadata, partly written by the browser.
 * @param recordId The record's id, used when the browser gave no valid id.
 * @returns The subject id.
 */
export function subjectOf(
  metadata: Record<string, unknown> | null | undefined,
  recordId: string,
): string {
  const parsed = subjectIdSchema.safeParse(metadata?.[SUBJECT_KEY]);
  return parsed.success ? parsed.data : stableUuid(`subject:${recordId}`);
}
