import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.object({
  status: z.enum(["PENDING", "PUBLISHED", "REJECTED"]).default("PENDING"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** List reviews to moderate. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { status, limit, offset } = parseInput(schema, req.query);
  const [reviews, count] = await (
    await getRuntime(req.scope)
  ).reviews.listAndCountReviews(
    { status },
    { relations: ["photos"], order: { created_at: "ASC" }, take: limit, skip: offset },
  );
  res.json({ reviews, count });
}
