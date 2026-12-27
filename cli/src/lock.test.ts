import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { alone } from "./lock.ts";

let root: string;
const lock = () => join(root, ".store/lock");
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "store-"));
});
afterEach(() => rmSync(root, { recursive: true }));

it("lets one command at a time work on a store, also after one that failed", async () => {
  await alone(root, async () => {
    await expect(alone(root, async () => "second")).rejects.toThrow("Another command");
  });
  await expect(alone(root, () => Promise.reject(new Error("broken")))).rejects.toThrow("broken");
  expect(existsSync(lock())).toBe(false);
  expect(await alone(root, async () => "next")).toBe("next");
});

it("does not wait for a command that was stopped", async () => {
  mkdirSync(join(root, ".store"));
  // No system gives a process this number.
  writeFileSync(lock(), "2147483646");
  expect(await alone(root, async () => "next")).toBe("next");
});
