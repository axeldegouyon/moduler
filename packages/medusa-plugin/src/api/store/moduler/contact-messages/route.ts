import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { localeSchema } from "@modulerjs/config";
import { z } from "zod";
import { emailText, longText, parseInput, shortText } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  name: shortText,
  email: emailText,
  message: longText,
  locale: localeSchema,
  request_id: z.uuid(),
});

/** Forward the contact form to the store's support address. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { name, email, message, request_id } = parseInput(schema, req.body);
  const { emails, config } = await getRuntime(req.scope);
  await emails.send({
    template: "contact_message",
    to: config.identity.supportEmail,
    locale: config.defaultLocale,
    idempotencyKey: `contact:${request_id}`,
    data: { name, reply_to: email, message },
  });
  res.sendStatus(204);
}
