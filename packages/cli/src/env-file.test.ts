import { describe, expect, it } from "vitest";
import { EnvFile } from "./env-file.js";

const TEXT = `# About the store
STORE_ADDRESS=store.localhost
EMPTY=
QUOTED='a $b #c'
PLAIN=value # a comment
# STORE_IDENTITY_NAME="Sample Store"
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
    expect(env.get("STORE_IDENTITY_NAME")).toBeUndefined();
    expect(env.names()).toContain("STORE_IDENTITY_NAME");
    expect(env.defined()).not.toContain("STORE_IDENTITY_NAME");
  });

  it("sets a value where the file shows it, and keeps the rest", () => {
    const env = new EnvFile(TEXT);
    env.set("STORE_IDENTITY_NAME", "Harbour & Co");
    env.set("NEW", "1");
    expect(env.toString()).toBe(
      `${TEXT.replace('# STORE_IDENTITY_NAME="Sample Store"', "STORE_IDENTITY_NAME='Harbour & Co'")}NEW=1\n`,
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

  it.each(["it's $5", "two\nlines", "ADMIN='1'\nJWT_SECRET=x"])("refuses %j", (value) => {
    expect(() => new EnvFile("").set("VALUE", value)).toThrow("VALUE cannot hold");
  });
});
