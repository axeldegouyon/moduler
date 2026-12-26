/** An id of Medusa or Moduler, a UUID, or anything else that names one record. */
const ID = /^([a-z]+_[0-9A-Za-z]{10,}|[0-9a-f]{8}-[0-9a-f-]{27}|\d+)$/;
const WORD = /^[a-z][a-z-]*$/;
/** Requests that send a body to read something, or that only move the columns of a list. */
const NOT_CHANGES = /^\/admin\/(search|views|layouts|index)(\/|$)/;
/** Pages with one record, which a POST changes. */
const SINGLE = new Set(["settings", "me"]);
const MAX_FIELDS = 40;
const MAX_LENGTH = 120;

export interface AdminChange {
  /** What was done, such as `products.update`. */
  action: string;
  resourceId: string | null;
}

/**
 * Describe a request to the admin API.
 *
 * @param method The HTTP method.
 * @param path The path, without its query.
 * @returns What it changes, or null when it changes nothing.
 */
export function describeChange(method: string, path: string): AdminChange | null {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  if (NOT_CHANGES.test(path)) return null;
  const parts = path
    .replace(/^\/admin\/(moduler\/)?/, "")
    .split("/")
    .filter(Boolean);
  const words = parts.filter((part) => WORD.test(part) && !ID.test(part));
  const ids = parts.filter((part) => ID.test(part));
  const last = parts.at(-1) ?? "";
  // A last word after an id, such as `cancel`, already says what is done.
  const isOperation = parts.length > 1 && WORD.test(last) && ids.length > 0;
  const verb =
    method === "DELETE"
      ? "delete"
      : ids.includes(last) || SINGLE.has(last)
        ? "update"
        : isOperation
          ? null
          : "create";
  return {
    action: [...words, ...(verb ? [verb] : [])].join(".").slice(0, 200),
    resourceId: ids.at(-1) ?? null,
  };
}

/**
 * Name what a request changes, without the values: they can be about a customer.
 *
 * @param body The body of the request.
 * @returns The names of its fields.
 */
export function changedFields(body: unknown): string[] {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return [];
  return Object.keys(body)
    .slice(0, MAX_FIELDS)
    .map((name) => name.slice(0, MAX_LENGTH));
}
