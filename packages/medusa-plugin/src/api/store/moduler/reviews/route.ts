import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { localeSchema } from "@modulerjs/config";
import { z } from "zod";
import { idText, longText, parseInput, shortText, tokenText } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  token: tokenText,
  locale: localeSchema,
  reviews: z
    .array(
      z.strictObject({
        line_id: idText,
        rating: z.number().int().min(1).max(5),
        title: shortText.optional(),
        body: longText,
        display_name: z.string().trim().min(1).max(60),
        publish_consent: z.boolean(),
        photos: z.array(z.base64()).max(3).default([]),
      }),
    )
    .min(1)
    .max(20),
});

/** Receive the reviews of a delivered order, for moderation. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { token, locale, reviews } = parseInput(schema, req.body);
  const { reviewDesk, config } = await getRuntime(req.scope);
  if (!config.flags.reviews) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This store has no reviews any more");
  }
  await reviewDesk.submit(token, locale, reviews);
  res.sendStatus(201);
}
