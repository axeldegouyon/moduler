import { root } from "./env.ts";
import { securityHeaders, writeShop } from "@moduler/storefront/next-config";
import type { NextConfig } from "next";

// The pages of the modules, and what each theme shows. Next finds them as if they were written here.
writeShop(root);

const imageHosts = (process.env.IMAGE_HOSTS ?? "").split(",").filter(Boolean);

const nextConfig: NextConfig = {
  // The image only holds the files the server needs.
  output: process.env.STANDALONE ? "standalone" : undefined,
  outputFileTracingRoot: root,
  poweredByHeader: false,
  // Otherwise "npm run dev" adds an AGENTS.md to the repo of the store.
  agentRules: false,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: imageHosts.map((hostname) => ({ protocol: "https", hostname })),
  },
  headers: async () => securityHeaders(),
};

export default nextConfig;
