import { describe, expect, it } from "vitest";
import { EnvFile } from "../../cli/src/store/env-file.ts";

const TEXT = `# About the store
STORE_ADDRESS=store.localhost
EMPTY=
QUOTED='a $b #c'
PLAIN=value # a comment
# LABEL="Sample Store"
`;

describe("EnvFile", () => {
  it("reads values with and without quotes", () => {
    const env = new EnvFile(TEXT);
    expect(["STORE_ADDRESS", "EMPTY", "QUOTED", "PLAIN"].map((name) => env.get(name))).toEqual([
      "store.localhost",
      undefined,
      "a $b #c",
      "value",
    ]);
    expect(env.get("LABEL")).toBeUndefined();
    expect(env.names()).toContain("LABEL");
    expect(env.defined()).not.toContain("LABEL");
  });

  it("removes a variable with the comment that explains it", () => {
    const env = new EnvFile("A=1\n# B is\n# old.\nB=2\n# C=3\nB=4\nD=5\n");
    env.remove("B");
    env.remove("missing");
    expect(env.toString()).toBe("A=1\n# C=3\nD=5\n");
  });

  it("sets a value where the file shows it, and keeps the rest", () => {
    const env = new EnvFile(TEXT);
    env.set("LABEL", "Harbour & Co");
    env.set("NEW", "1");
    expect(env.toString()).toBe(
      `${TEXT.replace('# LABEL="Sample Store"', "LABEL='Harbour & Co'")}NEW=1\n`,
    );
  });

  it.each(["", "p@ss$HOME", 'say "hi" $1', "it's", "a b", "#1", '[{"a":1}]'])(
    "gives back %j",
    (value) => {
      const env = new EnvFile("");
      env.set("VALUE", value);
      expect(new EnvFile(env.toString()).get("VALUE") ?? "").toBe(value);
    },
  );

  it.each(["it's $5", "two\nlines", "ADMIN='1'\nOTHER=x"])("refuses %j", (value) => {
    expect(() => new EnvFile("").set("VALUE", value)).toThrow("VALUE cannot hold");
  });
});
