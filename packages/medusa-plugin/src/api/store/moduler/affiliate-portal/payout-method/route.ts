import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { localeSchema } from "@modulerjs/config";
import { z } from "zod";
import { actorId, emailText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const RECENT_SIGN_IN_S = 15 * 60;
const schema = z.strictObject({
  provider: z.enum(["PAYPAL", "STRIPE"]),
  email: emailText.optional(),
  locale: localeSchema,
});

/** Choose how to be paid, only just after signing in. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { provider, email, locale } = parseInput(schema, req.body);
  const { auth_context } = req as MedusaRequest & { auth_context?: { iat?: number } };
  if (Date.now() / 1000 - (auth_context?.iat ?? 0) > RECENT_SIGN_IN_S) {
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Sign in again to change how you are paid");
  }
  res.json(
    await (
      await getRuntime(req.scope)
    ).payouts.chooseMethod(actorId(req), { provider, email }, locale),
  );
}
