import type { ExecArgs } from "@medusajs/framework/types";
import { setupIntegrations } from "@modulerjs/medusa-plugin/integrations";
import { getRuntime } from "@modulerjs/medusa-plugin/runtime";
import { integrations } from "../integrations";

/**
 * Prepare the store's email and marketing tools: Dittofeed gets the default emails and their
 * journeys. It can run after every upgrade: the emails that exist are kept as the store wrote
 * them. A tool that needs no preparation, such as SMTP, is left alone.
 *
 * @param args Medusa's container.
 * @throws If a tool is not set up or refuses a request.
 */
export default async function emails({ container }: ExecArgs): Promise<void> {
  const { config } = await getRuntime(container);
  const { created, toStart } = await setupIntegrations(config, integrations);
  const logger = container.resolve("logger");
  logger.info(`Emails created: ${created.join(", ") || "none"}`);
  if (toStart.length)
    logger.info(`To review and start in the marketing tool: ${toStart.join(", ")}`);
}
