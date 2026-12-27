import { defineModule, z } from "@modulerjs/config";

/** Cloudflare, when the domain of the store goes through it. */
export const cloudflare = defineModule({
  family: "cdn",
  name: "cloudflare",
  title: "Cloudflare",
  settings: z.strictObject({
    /** The zone of the store's domain. */
    zoneId: z.string().regex(/^[0-9a-f]{32}$/, "must be the 32 characters of a zone id"),
  }),
  /** A token that can only purge the cache of this zone. */
  secrets: ["apiToken"],
});

export default cloudflare;
