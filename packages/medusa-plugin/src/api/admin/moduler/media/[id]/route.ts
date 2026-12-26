import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "zod";
import { idText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const textsSchema = z.strictObject({
  alt: z.record(z.string().max(20), z.string().trim().max(300)),
});

/** Say what a picture shows, in each language. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { alt } = parseInput(textsSchema, req.body);
  const { mediaStore, storefrontCache, config } = await getRuntime(req.scope);
  if (Object.keys(alt).some((locale) => !config.locales.includes(locale))) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "The store does not have this language");
  }
  await mediaStore.describe(parseInput(idText, req.params.id), alt);
  await storefrontCache.expirePages();
  res.sendStatus(204);
}

/** Delete a picture that no page shows. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (await getRuntime(req.scope)).mediaLibrary.remove(parseInput(idText, req.params.id));
  res.sendStatus(204);
}
