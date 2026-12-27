import { defineModule, z } from "@modulerjs/config";

/** What Google's script receives. */
export interface GoogleTagBrowserSettings {
  tagId: string;
  purchaseLabel?: string;
}

/** The countries whose Google domain is not `google.<country>`. */
const DOMAINS: Readonly<Record<string, string>> = { cy: "com.cy", gb: "co.uk", mt: "com.mt" };

/** Google Ads: conversions and remarketing, with the Google tag. */
export const googleTag = defineModule({
  family: "analytics",
  name: "googleTag",
  title: "Google Ads",
  settings: z.strictObject({
    tagId: z.string().regex(/^AW-\d+$/, 'must be a Google Ads tag, such as "AW-123456789"'),
    /** The label of the purchase conversion. Without it, only remarketing works. */
    purchaseLabel: z.string().min(1).optional(),
  }),
  purposes: () => ["MARKETING"],
  origins: (_settings, { countries }) => {
    const tag = "https://www.googletagmanager.com";
    const ads = "https://www.googleadservices.com";
    const remarketing = "https://googleads.g.doubleclick.net";
    const google = [
      "https://www.google.com",
      ...countries.map((country) => `https://www.google.${DOMAINS[country] ?? country}`),
    ];
    const measures = [
      tag,
      ads,
      remarketing,
      "https://ad.doubleclick.net",
      "https://pagead2.googlesyndication.com",
      ...google,
    ];
    return {
      script: [tag, ads, remarketing, "https://www.google.com"],
      image: measures,
      connect: measures,
      frame: [tag],
    };
  },
  forBrowser: (settings) => ({ ...settings }) satisfies GoogleTagBrowserSettings,
});

export default googleTag;
