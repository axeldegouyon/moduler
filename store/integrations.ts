import { googleTag } from "@modulerjs/integration-analytics-google-tag";
import { meta } from "@modulerjs/integration-analytics-meta";
import { umami } from "@modulerjs/integration-analytics-umami";
import { dittofeedEmail } from "@modulerjs/integration-email-dittofeed";
import { smtp } from "@modulerjs/integration-email-smtp";
import { dittofeedMarketing } from "@modulerjs/integration-marketing-dittofeed";
import { paypal } from "@modulerjs/integration-payment-paypal";

/**
 * The outside services this store can use; `.env` names those it does use, with their accounts. Each one also has an adapter in `apps/backend/src/integrations.ts`, a
 * tracker in `apps/storefront/src/lib/trackers.ts`, or a component in
 * `apps/storefront/src/lib/payments.ts`.
 *
 * To connect another service, describe it with `defineIntegration` of `@modulerjs/config`.
 */
export const integrations = [
  smtp,
  dittofeedEmail,
  dittofeedMarketing,
  umami,
  meta,
  googleTag,
  paypal,
] as const;
