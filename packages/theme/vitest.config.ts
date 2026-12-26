import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    environmentOptions: { jsdom: { url: "http://localhost:3000/en" } },
    include: ["testing/**/*.test.tsx"],
    setupFiles: ["testing/setup.ts"],
    // Next's own files use imports that only a bundler resolves.
    server: { deps: { inline: [/next/, /@modulerjs/] } },
    coverage: { provider: "v8", include: ["default/**/*.{ts,tsx}"] },
  },
});
