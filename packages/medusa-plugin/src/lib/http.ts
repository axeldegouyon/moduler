import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "zod";
import { CsvError, parseCsv, toCsv } from "./csv";

/** Shortest and longest texts accepted from a public form. */
export const shortText = z.string().trim().min(1).max(200);
export const longText = z.string().trim().min(1).max(5000);
export const emailText = z.email().max(254);
export const idText = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const tokenText = z.string().min(20).max(1000);

/**
 * Validate untrusted input.
 *
 * @param schema What is accepted.
 * @param input A request body or query.
 * @returns The validated input.
 * @throws {MedusaError} If it is invalid; the message names the fields and never their value.
 */
export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const problems = result.error.issues.map(
    (issue) => `${issue.path.join(".") || "request"}: ${issue.code}`,
  );
  throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid request: ${problems.join("; ")}`);
}

/**
 * Get the signed-in actor of a request.
 *
 * @param req A request behind an authentication middleware.
 * @returns The id of the customer or the admin user.
 * @throws {MedusaError} If nobody is signed in.
 */
export function actorId(req: MedusaRequest): string {
  const { auth_context } = req as MedusaRequest & { auth_context?: { actor_id?: string } };
  if (!auth_context?.actor_id) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Sign in first");
  }
  return auth_context.actor_id;
}

/** @param req A request. @returns Where it comes from, as the sign-in log keeps it. */
export function originOf(req: MedusaRequest): { ip?: string; device?: string } {
  return { ip: req.ip, device: req.get("user-agent") };
}

/**
 * Get the language of a request. Medusa reads it from the query or a header.
 *
 * @param req A request of the storefront.
 * @returns The language, if the request names one.
 */
export function localeOf(req: MedusaRequest): string | undefined {
  return (req as MedusaRequest & { locale?: string }).locale;
}

/**
 * Read a CSV sent by an operator.
 *
 * @param text The file.
 * @param columns The columns it must have.
 * @returns One record per row.
 * @throws {MedusaError} If it is not a valid CSV; the message says where.
 */
export function readCsv(text: string, columns: readonly string[]): Record<string, string>[] {
  try {
    return parseCsv(text, columns);
  } catch (error) {
    if (!(error instanceof CsvError)) throw error;
    throw new MedusaError(MedusaError.Types.INVALID_DATA, error.message);
  }
}

/**
 * Answer with a CSV file.
 *
 * @param res The response.
 * @param fileName The name of the file.
 * @param rows The rows; the first one gives the columns.
 */
export function sendCsv(
  res: MedusaResponse,
  fileName: string,
  rows: readonly Record<string, unknown>[],
): void {
  res.setHeader("content-type", "text/csv; charset=utf-8");
  res.setHeader("content-disposition", `attachment; filename="${fileName}"`);
  res.send(toCsv(Object.keys(rows[0] ?? {}), rows));
}
