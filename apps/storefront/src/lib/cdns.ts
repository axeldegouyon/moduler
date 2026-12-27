import "server-only";
import type { CdnAdapters } from "@modulerjs/config";
import { CloudflareCdn } from "@modulerjs/module-cdn-cloudflare/server";
import { CloudFrontCdn } from "@modulerjs/module-cdn-cloudfront/server";
import { FastlyCdn } from "@modulerjs/module-cdn-fastly/server";
import { SandboxCdn } from "@modulerjs/module-cdn-sandbox/server";

/**
 * The CDNs of `store/integrations.ts`, by name. `STORE_CDN_ADAPTER_KEY` chooses the one in front
 * of the store, and `infra/caddy/visitors` has a file for each. An adapter of your own implements
 * `ContentDeliveryNetwork` of `@modulerjs/config`.
 */
export const cdns: CdnAdapters = {
  cloudflare: (context) => new CloudflareCdn(context),
  fastly: (context) => new FastlyCdn(context),
  cloudfront: (context) => new CloudFrontCdn(context),
  sandbox: (context) => new SandboxCdn(context),
};
