import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "**/dist/",
    "**/.medusa/",
    "**/.next/",
    "**/coverage/",
    "**/migrations/",
    "site/",
    ".claude/",
    ".agent/",
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      eqeqeq: "error",
      "no-console": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["**/*.tsx"],
    plugins: { "react-hooks": reactHooks },
    rules: { "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "error" },
  },
  {
    files: ["**/*.js", "**/*.cjs", "**/*.mjs"],
    languageOptions: { globals: { module: "writable", require: "readonly", process: "readonly" } },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // The storefront has no logger: its errors go to the console of the server or the browser.
    files: ["packages/storefront-kit/**"],
    rules: { "no-console": ["error", { allow: ["error"] }] },
  },
  {
    // It talks to the operator in the terminal.
    files: ["packages/cli/**"],
    rules: { "no-console": "off" },
  },
  {
    files: ["scripts/**"],
    languageOptions: {
      globals: { console: "readonly", crypto: "readonly", fetch: "readonly", URL: "readonly" },
    },
    rules: { "no-console": "off" },
  },
  {
    files: ["**/*.test.ts", "**/*.test.tsx", "**/*.spec.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
  prettier,
);
