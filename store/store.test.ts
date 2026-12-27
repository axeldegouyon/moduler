import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { storeVariables } from "@modulerjs/config";
import { integrations } from "@store/settings/integrations";
import { storeMessages } from "./messages/index.ts";
import config from "./store.config.ts";

test("every language has the same texts", () => {
  const expected = Object.keys(storeMessages(config.defaultLocale)).sort();
  for (const locale of config.locales) {
    assert.deepEqual(Object.keys(storeMessages(locale)).sort(), expected, locale);
  }
});

test("every service can be chosen in `.env`, also with Docker", () => {
  const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const names = storeVariables(integrations).map(({ name }) => name);
  const listed = (file: string, pattern: RegExp) =>
    new Set([...read(file).matchAll(pattern)].map((match) => match[1]!));
  const example = listed(".env.example", /^#? ?(STORE_[A-Z0-9_]+)=/gm);
  const container = listed("infra/settings.yaml", /^ +(STORE_[A-Z0-9_]+):/gm);
  assert.deepEqual(
    names.filter((name) => !example.has(name)),
    [],
    "missing in .env.example",
  );
  assert.deepEqual(names, [...container], "infra/settings.yaml");
});
