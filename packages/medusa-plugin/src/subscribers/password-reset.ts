import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { Modules } from "@medusajs/framework/utils";
import { hashToken } from "../lib/crypto";
import { getRuntime } from "../runtime";

/** Email an operator the link to choose a new password; other people have none. */
export default async function handle({
  event,
  container,
}: SubscriberArgs<{ entity_id: string; token: string; actor_type: string }>) {
  const { entity_id: email, token, actor_type } = event.data;
  if (actor_type !== "user") return;
  const { emails, config } = await getRuntime(container);
  const [operator] = await container.resolve(Modules.USER).listUsers({ email });
  if (!operator) return;
  const url = new URL("/app/reset-password", process.env.ADMIN_URL ?? "http://localhost:9000");
  url.search = new URLSearchParams({ token, email }).toString();
  await emails.send({
    template: "operator_password_reset",
    to: email,
    locale: config.defaultLocale,
    idempotencyKey: `password-reset:${hashToken(token)}`,
    data: { store_name: config.identity.name, reset_url: url.href },
  });
}

export const config: SubscriberConfig = { event: "auth.password_reset" };
