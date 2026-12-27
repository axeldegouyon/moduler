import { root } from "./env.ts";
import { securityHeaders } from "@modulerjs/storefront/next-config";
import type { NextConfig } from "next";

const imageHosts = (process.env.IMAGE_HOSTS ?? "").split(",").filter(Boolean);

const nextConfig: NextConfig = {
  // The image only holds the files the server needs.
  output: process.env.STANDALONE ? "standalone" : undefined,
  outputFileTracingRoot: root,
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: imageHosts.map((hostname) => ({ protocol: "https", hostname })),
  },
  headers: async () => securityHeaders(),
};

export default nextConfig;
