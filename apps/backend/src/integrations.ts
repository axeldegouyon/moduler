import type { IntegrationAdapters } from "@modulerjs/config";
import { MetaSink } from "@modulerjs/integration-analytics-meta/server";
import { DittofeedMailer } from "@modulerjs/integration-email-dittofeed/server";
import { SmtpMailer } from "@modulerjs/integration-email-smtp/server";
import { DittofeedMarketing } from "@modulerjs/integration-marketing-dittofeed/server";
import { paypalPayments } from "@modulerjs/integration-payment-paypal/server";

/**
 * The server side of the integrations of `store/integrations.ts`, by name. Only those that
 * `.env` chooses are created. An adapter of your own implements `TransactionalMailer`,
 * `MarketingGateway` or `EventSink` of `@modulerjs/config`, or names a payment module of Medusa.
 */
export const integrations: IntegrationAdapters = {
  email: {
    // To change words, give your own: `new SmtpMailer(context, { en: { order_placed: { … } } })`.
    smtp: (context) => new SmtpMailer(context),
    dittofeed: (context) => new DittofeedMailer(context),
  },
  marketing: { dittofeed: (context) => new DittofeedMarketing(context) },
  analytics: { meta: (context) => new MetaSink(context) },
  payments: { paypal: paypalPayments },
};
