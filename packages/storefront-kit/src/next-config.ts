import type { StoreConfig } from "@modulerjs/config";
import { serialize } from "next-mdx-remote/serialize";
import remarkGfm from "remark-gfm";
import { onlyApprovedComponents } from "./pages/approved-components.js";
import { PageList } from "./pages/page-list.js";

/**
 * Build the security headers that are the same for every answer of every store. The proxy adds
 * those that depend on the store config, because the config is only known when the store runs.
 *
 * @returns The headers, as Next's `headers()` expects them.
 */
export function securityHeaders(): {
  source: string;
  headers: { key: string; value: string }[];
}[] {
  return [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        {
          key: "Permissions-Policy",
          value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://js.stripe.com")',
        },
      ],
    },
  ];
}

/**
 * Check the store's content; a build must stop when a required page is missing or a
 * page cannot be shown.
 *
 * @param config The store config.
 * @param contentDirectory Where the MDX files are.
 * @throws {Error} If the content is not complete.
 */
export async function checkContent(config: StoreConfig, contentDirectory: string): Promise<void> {
  const pages = new PageList(contentDirectory, config.locales, true);
  for (const warning of pages.check()) process.emitWarning(warning);
  for (const { locale, slug, source } of config.locales.flatMap((locale) => pages.list(locale))) {
    try {
      await serialize(source, {
        mdxOptions: { remarkPlugins: [remarkGfm, onlyApprovedComponents] },
      });
    } catch (error) {
      throw new Error(`${locale}/${slug}.mdx: ${(error as Error).message}`, { cause: error });
    }
  }
}
