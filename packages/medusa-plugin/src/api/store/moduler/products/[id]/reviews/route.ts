import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { parseInput } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

const schema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  offset: z.coerce.number().int().min(0).default(0),
});

/** List the published reviews of a product, those with photos first. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { limit, offset } = parseInput(schema, req.query);
  const { reviews, config } = await getRuntime(req.scope);
  if (!config.flags.reviews) {
    res.json({ reviews: [], count: 0, average: null });
    return;
  }
  const page = await reviews.listPublished(req.params.id, { skip: offset, take: limit });
  res.json({
    count: page.count,
    average: page.average,
    reviews: page.reviews.map((review) => ({
      id: review.id,
      rating: review.rating,
      title: review.title,
      body: review.body,
      display_name: review.display_name,
      locale: review.locale,
      created_at: review.created_at,
      photos: review.photos.map((photo) => photo.url),
    })),
  });
}
