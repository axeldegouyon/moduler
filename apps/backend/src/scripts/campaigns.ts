import type { ExecArgs } from "@medusajs/framework/types";
import { setupMarketing } from "@modulerjs/medusa-plugin/integrations";
import { getRuntime } from "@modulerjs/medusa-plugin/runtime";
import { integrations } from "../integrations";

/**
 * Prepare the store's marketing tool: Dittofeed gets the default campaigns and their journeys. It
 * can run after every upgrade: the campaigns that exist are kept as the store wrote them. A tool
 * that needs no preparation is left alone.
 *
 * @param args Medusa's container.
 * @throws If the tool is not set up or refuses a request.
 */
export default async function campaigns({ container }: ExecArgs): Promise<void> {
  const { config } = await getRuntime(container);
  const { created, toStart } = await setupMarketing(config, integrations);
  const logger = container.resolve("logger");
  logger.info(`Campaigns created: ${created.join(", ") || "none"}`);
  if (toStart.length)
    logger.info(`To review and start in the marketing tool: ${toStart.join(", ")}`);
}
