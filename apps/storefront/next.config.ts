import { root } from "./env.ts";
import { join } from "node:path";
import { checkContent, securityHeaders, themeAlias } from "@modulerjs/storefront-kit/next-config";
import config from "@store/settings";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants.js";

const imageHosts = (process.env.IMAGE_HOSTS ?? "").split(",").filter(Boolean);

export default async function nextConfig(phase: string): Promise<NextConfig> {
  if (phase === PHASE_PRODUCTION_BUILD) await checkContent(config, join(root, "store/content"));
  return {
    // The image only holds the files the server needs.
    output: process.env.STANDALONE ? "standalone" : undefined,
    outputFileTracingRoot: root,
    outputFileTracingIncludes: { "/**": ["../../store/content/**/*"] },
    poweredByHeader: false,
    transpilePackages: ["@store/settings"],
    turbopack: { resolveAlias: themeAlias(config, root) },
    images: {
      formats: ["image/avif", "image/webp"],
      remotePatterns: imageHosts.map((hostname) => ({ protocol: "https", hostname })),
    },
    headers: async () => securityHeaders(),
  };
}
