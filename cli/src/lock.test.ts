import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { alone } from "./lock.ts";
import { workFolder } from "./paths.ts";

let root: string;
const lock = () => join(root, "local/state/lock");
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
  mkdirSync(join(root, "local/state"), { recursive: true });
  // No system gives a process this number.
  writeFileSync(lock(), "2147483646");
  expect(await alone(root, async () => "next")).toBe("next");
});

it("waits for its turn when it is patient, and cleans up after a command that was stopped", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"], shouldAdvanceTime: true, advanceTimeDelta: 500 });
  const steps: string[] = [];
  workFolder(root, "left");
  const first = alone(root, async () => {
    steps.push("first");
    expect(readdirSync(join(root, "local/state"))).toEqual(["lock"]);
    await new Promise((resolve) => setTimeout(resolve, 3000));
    steps.push("over");
  });
  await Promise.all([first, alone(root, async () => steps.push("second"), true)]);
  expect(steps).toEqual(["first", "over", "second"]);
  vi.useRealTimers();
});
