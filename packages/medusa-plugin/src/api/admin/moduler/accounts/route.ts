import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { actorId, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";
import { noteChanges } from "../../../admin-guards";
import { inviteSchema } from "./schema";

/** List the people who use the admin, and those who were invited. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { accounts } = await getRuntime(req.scope);
  res.json({ accounts: await accounts.list() });
}

/** Invite someone by email. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const person = parseInput(inviteSchema, req.body);
  await (await getRuntime(req.scope)).accounts.invite(person, actorId(req));
  noteChanges(res, [`email: ${person.email}`, `role: ${person.role}`]);
  res.sendStatus(201);
}
