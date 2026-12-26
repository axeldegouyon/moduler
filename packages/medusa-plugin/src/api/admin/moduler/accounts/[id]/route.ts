import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { actorId, idText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";
import { noteChanges } from "../../../../admin-guards";
import { changeSchema } from "../schema";

/** Change an account: its name, its email, its phone or its role. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const id = parseInput(idText, req.params.id);
  const changes = parseInput(changeSchema, req.body);
  const { accounts } = await getRuntime(req.scope);
  noteChanges(res, await accounts.change(id, changes, actorId(req)));
  res.sendStatus(204);
}

/** Remove an account or an invitation. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const id = parseInput(idText, req.params.id);
  await (await getRuntime(req.scope)).accounts.remove(id, actorId(req));
  res.sendStatus(204);
}
