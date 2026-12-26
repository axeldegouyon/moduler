import type { IntegrationAdapters } from "@modulerjs/config";
import { MetaSink } from "@modulerjs/module-analytics-meta/server";
import { SandboxSink } from "@modulerjs/module-analytics-sandbox/server";
import { SandboxMailer } from "@modulerjs/module-email-sandbox/server";
import { SmtpMailer } from "@modulerjs/module-email-smtp/server";
import { DittofeedMarketing } from "@modulerjs/module-marketing-dittofeed/server";
import { SandboxMarketing } from "@modulerjs/module-marketing-sandbox/server";
import { paypalPayments } from "@modulerjs/module-payment-paypal/server";
import { sandboxPayments } from "@modulerjs/module-payment-sandbox/server";

/**
 * The server side of the integrations of `store/integrations.ts`, by name. Only those that
 * `.env` chooses are created. An adapter of your own implements `TransactionalMailer`,
 * `MarketingGateway` or `EventSink` of `@modulerjs/config`, or names a payment module of Medusa.
 */
export const integrations: IntegrationAdapters = {
  email: {
    smtp: (context) => new SmtpMailer(context),
    sandbox: (context) => new SandboxMailer(context),
  },
  marketing: {
    dittofeed: (context) => new DittofeedMarketing(context),
    sandbox: (context) => new SandboxMarketing(context),
  },
  analytics: {
    meta: (context) => new MetaSink(context),
    sandbox: (context) => new SandboxSink(context),
  },
  payments: { paypal: paypalPayments, sandbox: sandboxPayments },
};
