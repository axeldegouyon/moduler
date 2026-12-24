import type { Context } from "@medusajs/framework/types";

interface SqlManager {
  execute<T>(sql: string, params?: unknown[]): Promise<T>;
}

/**
 * Run raw SQL inside the running transaction, for locks and atomic updates.
 *
 * @param sharedContext The running transaction.
 * @param statement The statement, with `?` placeholders.
 * @param params The values, always passed apart from the statement.
 * @returns The rows.
 */
export function sql<T = unknown>(
  sharedContext: Context,
  statement: string,
  params: unknown[] = [],
): Promise<T> {
  return (sharedContext.transactionManager as SqlManager).execute<T>(statement, params);
}

/**
 * Make concurrent transactions that share a key run one after the other.
 *
 * @param sharedContext The running transaction, which holds the lock until it ends.
 * @param key What is being changed.
 */
export async function lockKey(sharedContext: Context, key: string): Promise<void> {
  await sql(sharedContext, "select pg_advisory_xact_lock(hashtextextended(?, 0))", [key]);
}
