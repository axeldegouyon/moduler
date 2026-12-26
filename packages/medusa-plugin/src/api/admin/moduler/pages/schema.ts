import { z } from "zod";
import { idText } from "../../../../lib/http";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((text) => text || null);

/** A whole page, as the editor sends it. */
export const pageSchema = z.strictObject({
  type: z.enum(["PAGE", "LEGAL", "BLOG"]),
  status: z.enum(["DRAFT", "PUBLISHED"]),
  role: optional(40),
  tags: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    .default([])
    .transform((tags) => [...new Set(tags)]),
  hero_media_id: idText.nullish().transform((id) => id ?? null),
  texts: z.record(
    z.string().max(20),
    z.strictObject({
      title: z.string().trim().min(1).max(120),
      path: z.string().trim().max(100).default(""),
      description: z.string().trim().max(320).default(""),
      content: z.string().max(200_000).default(""),
      seo_title: optional(120),
      seo_description: optional(320),
    }),
  ),
});
