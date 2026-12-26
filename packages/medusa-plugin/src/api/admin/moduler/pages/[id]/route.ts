import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { PAGE_ROLES } from "@modulerjs/config";
import { z } from "zod";
import { actorId, idText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";
import { pageSchema } from "../schema";

const changeSchema = pageSchema.extend({
  /** What the editor opened, so that it does not undo what someone else saved meanwhile. */
  updated_at: z.iso.datetime(),
});

/** Give a page with everything the editor needs. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { pageStore, mediaLibrary, links, config } = await getRuntime(req.scope);
  const page = await pageStore.retrievePage(parseInput(idText, req.params.id), {
    relations: ["texts", "media"],
  });
  res.json({
    page,
    media: await mediaLibrary.pictures(page.media.map(({ media_id }) => media_id)),
    locales: config.locales,
    roles: PAGE_ROLES,
    store_url: links.storeUrl,
  });
}

/** Replace a page. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { updated_at: updatedAt, ...draft } = parseInput(changeSchema, req.body);
  const id = parseInput(idText, req.params.id);
  const { pages } = await getRuntime(req.scope);
  res.json({ page: await pages.save(draft, actorId(req), { id, updatedAt }) });
}

/** Delete a page. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (await getRuntime(req.scope)).pages.remove(parseInput(idText, req.params.id));
  res.sendStatus(204);
}
