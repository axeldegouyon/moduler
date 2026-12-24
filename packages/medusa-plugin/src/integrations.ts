import {
  type AdapterContext,
  type AdapterFactory,
  type ContactResolver,
  type EventSink,
  type EventSinkFactory,
  type IntegrationAdapters,
  type MarketingGateway,
  type SetupReport,
  type StoreConfig,
  storeUrl,
  type TransactionalMailer,
} from "@moduler/config";
import { DittofeedMailer } from "./adapters/dittofeed/mailer";
import { DittofeedMarketing } from "./adapters/dittofeed/marketing";
import { MetaCapiSink } from "./adapters/meta-capi-sink";
import { SmtpMailer } from "./adapters/smtp/mailer";
import { chooseAdapter } from "./lib/adapters";

export { SmtpMailer } from "./adapters/smtp/mailer";
export type { CustomEmailCopies } from "./services/notifications/default-emails";

/** The adapters every store can name in its config, next to those it installs. */
const MAILERS: Readonly<Record<string, AdapterFactory<TransactionalMailer>>> = {
  dittofeed: (context) => new DittofeedMailer(context),
  smtp: (context) => new SmtpMailer(context),
};
const MARKETING: Readonly<Record<string, AdapterFactory<MarketingGateway>>> = {
  dittofeed: (context) => new DittofeedMarketing(context),
};

const NONE = "none";

/**
 * Build the service that sends the store's transactional emails.
 *
 * @param context The store config and its secrets.
 * @param adapters What the store installs.
 * @returns The mailer, or null when the store sends no email.
 * @throws {Error} If `email.adapterKey` names nothing that is installed.
 */
export function createMailer(
  context: AdapterContext,
  adapters: IntegrationAdapters = {},
): TransactionalMailer | null {
  const { adapterKey } = context.config.email;
  if (adapterKey === NONE) return null;
  const installed = { ...MAILERS, ...adapters.mailers };
  return chooseAdapter("email.adapterKey", adapterKey, installed)(context);
}

/**
 * Build the store's marketing tool.
 *
 * @param context The store config and its secrets.
 * @param adapters What the store installs.
 * @returns The tool, or null when the store has none.
 * @throws {Error} If `marketing.adapterKey` names nothing that is installed.
 */
export function createMarketing(
  context: AdapterContext,
  adapters: IntegrationAdapters = {},
): MarketingGateway | null {
  const { adapterKey } = context.config.marketing;
  if (adapterKey === NONE) return null;
  const installed = { ...MARKETING, ...adapters.marketing };
  return chooseAdapter("marketing.adapterKey", adapterKey, installed)(context);
}

/**
 * Build the services that receive the store's events: Meta, and those the store installs.
 *
 * @param context The store config and its secrets, and who the events are about.
 * @param adapters What the store installs.
 * @returns The sinks, by name.
 * @throws {Error} If `analytics.sinks` names something that is not installed.
 */
export function createEventSinks(
  context: AdapterContext & { contacts: ContactResolver },
  adapters: IntegrationAdapters = {},
): Record<string, EventSink> {
  const { flags, analytics } = context.config;
  const installed: Readonly<Record<string, EventSinkFactory>> = adapters.sinks ?? {};
  return {
    ...(flags.metaCapi && { meta: createMetaSink(context) }),
    ...Object.fromEntries(
      analytics.sinks.map((name) => [
        name,
        chooseAdapter("analytics.sinks", name, installed)(context),
      ]),
    ),
  };
}

/** @param context The store config, its secrets and its contacts. @returns The sink of Meta. */
function createMetaSink({
  config,
  env,
  contacts,
}: AdapterContext & { contacts: ContactResolver }): EventSink {
  return new MetaCapiSink(
    {
      pixelId: config.analytics.metaPixelId!,
      accessToken: env.META_CAPI_ACCESS_TOKEN!,
      apiVersion: config.analytics.metaApiVersion,
      storeUrl: storeUrl(config),
    },
    contacts,
  );
}

/**
 * Prepare the store's email and marketing tools, for example create their templates. It can run
 * again after an upgrade.
 *
 * @param config The store config.
 * @param adapters What the store installs.
 * @param env Where secrets are read.
 * @returns What was created, and what the operator has to start.
 * @throws If a tool refuses a request.
 */
export async function setupIntegrations(
  config: StoreConfig,
  adapters: IntegrationAdapters = {},
  env: AdapterContext["env"] = process.env,
): Promise<SetupReport> {
  const context = { config, env };
  const report: SetupReport = { created: [], toStart: [] };
  for (const tool of [createMailer(context, adapters), createMarketing(context, adapters)]) {
    const { created, toStart } = (await tool?.setup?.()) ?? { created: [], toStart: [] };
    report.created.push(...created);
    report.toStart.push(...toStart);
  }
  return report;
}
