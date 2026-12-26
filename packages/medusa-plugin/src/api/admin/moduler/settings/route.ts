import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";
import { noteChanges } from "../../../admin-guards";

/** The values are checked with the schema of the settings, which gives clearer messages. */
const schema = z.strictObject({
  values: z
    .record(z.string().max(100), z.unknown())
    .refine((values) => Object.keys(values).length > 0),
});

/** List the settings of the store, with the currencies that some of them have an amount in. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { settings, config } = await getRuntime(req.scope);
  const currencies = [...new Set(config.regions.map(({ currency }) => currency))];
  res.json({ settings: await settings.list(), currencies });
}

/** Change settings, all of them or none; `null` gives the default back. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { values } = parseInput(schema, req.body);
  const { settings } = await getRuntime(req.scope);
  noteChanges(res, await settings.change(values, actorId(req)));
  res.sendStatus(204);
}
