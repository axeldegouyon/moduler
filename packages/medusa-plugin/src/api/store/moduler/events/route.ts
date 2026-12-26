import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import {
  BROWSER_EVENTS,
  eventIdSchema,
  InvalidEventError,
  subjectIdSchema,
} from "@modulerjs/config";
import { z } from "zod";
import { parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  event_id: eventIdSchema,
  name: z.enum(BROWSER_EVENTS),
  subject_id: subjectIdSchema,
  properties: z.record(z.string(), z.unknown()),
  user_agent: z.string().max(512).optional(),
});

/** Receive an event from the storefront's `track()`. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  try {
    await (
      await getRuntime(req.scope)
    ).events.publish({
      name: body.name,
      eventId: body.event_id,
      subjectId: body.subject_id,
      userAgent: body.user_agent,
      properties: body.properties as never,
    });
  } catch (error) {
    if (!(error instanceof InvalidEventError)) throw error;
    throw new MedusaError(MedusaError.Types.INVALID_DATA, error.message);
  }
  res.sendStatus(202);
}
