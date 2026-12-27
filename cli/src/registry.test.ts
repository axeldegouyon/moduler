import { describe, expect, it } from "vitest";
import { CommandError } from "./env-file.ts";
import { fits, manifestText, Registry } from "./registry.ts";
import type { Runner } from "./runner.ts";

const NAME = "@modulerjs/module-email-post";
const registryWith = (answers: Record<string, unknown>) => {
  const runner: Runner = {
    run: async ([, action]) => JSON.stringify(answers[action!]) ?? "",
  };
  return new Registry(runner);
};
const store = new Map([["@modulerjs/config", "1.4.0"]]);
const release = (version: string, config: string, more = {}) => ({
  ...{ version, peerDependencies: { "@modulerjs/config": config } },
  ...more,
});

describe("the packages on npm", () => {
  it("are the official themes and modules only", async () => {
    const found = await registryWith({
      search: [
        { name: NAME, version: "1.1.0", description: "Emails by post." },
        { name: "@modulerjs/theme-linen" },
        { name: "@modulerjs/core" },
        { name: "@modulerjs/theme-testkit" },
        { name: "module-email-other" },
        { name: "@someone/module-email-other" },
      ],
    }).search();
    expect(found).toEqual([
      { name: NAME, description: "Emails by post." },
      { name: "@modulerjs/theme-linen", description: "" },
    ]);
  });

  it.each<[string, unknown, object]>([
    ["the last one", release("1.0.0", "^1.0.0"), { latest: "1.0.0", next: null }],
    [
      "one before the last, when that one needs a later store",
      [release("1.9.0", "^1.0.0"), release("1.10.0", "^1.2.0"), release("2.0.0", "^2.0.0")],
      { latest: "1.10.0", next: "2.0.0" },
    ],
    [
      "none, when the store is too old",
      release("2.0.0", "^2.0.0"),
      { latest: null, next: "2.0.0" },
    ],
    [
      "none that its authors took back",
      [release("1.0.0", "^1.0.0"), release("1.1.0", "^1.0.0", { deprecated: "It loses emails" })],
      { latest: "1.0.0", next: null },
    ],
  ])("give to a store %s", async (_name, view, expected) => {
    expect(await registryWith({ view }).versions(NAME, store)).toEqual(expected);
  });

  it("need npm", async () => {
    await expect(registryWith({}).search()).rejects.toThrow(
      new CommandError("npm did not answer."),
    );
  });

  it("go with a store that has what they expect, or that says nothing of it", () => {
    expect(fits(undefined, store)).toBe(true);
    expect(fits({ "@modulerjs/config": "^1.0.0", react: "^19.0.0" }, store)).toBe(true);
    expect(fits({ "@modulerjs/config": "^1.5.0" }, store)).toBe(false);
    expect(
      fits({ "@modulerjs/config": "^1.0.0" }, new Map([["@modulerjs/config", "1.5.0-beta.1"]])),
    ).toBe(true);
  });

  it("lose what only their authors need", () => {
    const text = manifestText({ name: NAME, scripts: {}, devDependencies: {}, dependencies: {} });
    expect(JSON.parse(text)).toEqual({ name: NAME, dependencies: {} });
  });
});
