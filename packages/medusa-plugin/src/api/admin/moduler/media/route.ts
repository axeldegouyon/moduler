import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, parseInput, shortText } from "../../../../lib/http";
import type { MediaRecord } from "../../../../modules/media/service";
import { getRuntime } from "../../../../runtime";
import type { MediaUse } from "../../../../services/media/media-library";

const listSchema = z.object({
  text: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  offset: z.coerce.number().int().min(0).default(0),
});

const uploadSchema = z.strictObject({
  name: shortText,
  /** The file, in base64. */
  content: z.base64().max(28_000_000),
});

/** @param file A picture. @param uses Where it is shown. @returns What the admin shows of it. */
function describe(file: MediaRecord, uses: MediaUse[] = []) {
  const { id, url, name, width, height, size, created_at, texts } = file;
  const alt = Object.fromEntries(texts.map((text) => [text.locale, text.alt]));
  return { id, url, name, width, height, size, created_at, alt, uses };
}

/** List the pictures of the library, newest first. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { text, limit, offset } = parseInput(listSchema, req.query);
  const { mediaStore, mediaLibrary, config } = await getRuntime(req.scope);
  const [files, count] = await mediaStore.listAndCountMediaFiles(
    { ...(text && { q: text }) } as never,
    { relations: ["texts"], order: { created_at: "DESC", id: "DESC" }, take: limit, skip: offset },
  );
  const uses = await mediaLibrary.usesOf(files.map(({ id }) => id));
  res.json({
    media: files.map((file) => describe(file, uses.get(file.id))),
    count,
    locales: config.locales,
  });
}

/** Add a picture to the library. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { name, content } = parseInput(uploadSchema, req.body);
  const { mediaLibrary } = await getRuntime(req.scope);
  const file = await mediaLibrary.add({
    name,
    content: Buffer.from(content, "base64"),
    operatorId: actorId(req),
  });
  res.status(201).json({ media: describe(file) });
}
