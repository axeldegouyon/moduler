import { googleTag } from "@modulerjs/module-analytics-google-tag";
import { meta } from "@modulerjs/module-analytics-meta";
import { analyticsSandbox } from "@modulerjs/module-analytics-sandbox";
import { umami } from "@modulerjs/module-analytics-umami";
import { cloudflare } from "@modulerjs/module-cdn-cloudflare";
import { cloudfront } from "@modulerjs/module-cdn-cloudfront";
import { fastly } from "@modulerjs/module-cdn-fastly";
import { cdnSandbox } from "@modulerjs/module-cdn-sandbox";
import { emailSandbox } from "@modulerjs/module-email-sandbox";
import { smtp } from "@modulerjs/module-email-smtp";
import { dittofeedMarketing } from "@modulerjs/module-marketing-dittofeed";
import { marketingSandbox } from "@modulerjs/module-marketing-sandbox";
import { paypal } from "@modulerjs/module-payment-paypal";
import { paymentSandbox } from "@modulerjs/module-payment-sandbox";

/**
 * The outside services this store can use; `.env` names those it does use, with their accounts.
 * Each one also has an adapter in `apps/backend/src/integrations.ts`, or its part in
 * `apps/storefront/src/lib`: `trackers.ts`, `payments.ts` or `cdns.ts`.
 *
 * A sandbox stands for a service during development: nothing real happens with it.
 *
 * To connect another service, describe it with `defineIntegration` of `@modulerjs/config`.
 */
export const integrations = [
  smtp,
  emailSandbox,
  dittofeedMarketing,
  marketingSandbox,
  umami,
  meta,
  googleTag,
  analyticsSandbox,
  paypal,
  paymentSandbox,
  cloudflare,
  fastly,
  cloudfront,
  cdnSandbox,
] as const;
