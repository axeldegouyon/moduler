import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { alone } from "../../cli/src/server/lock.ts";
import { workFolder } from "../../cli/src/store/paths.ts";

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

// No system gives a process this number. A power cut can leave an empty file.
const STOPPED = ["2147483646", ""];
it.each(STOPPED)("does not wait for a command that was stopped (%j)", async (owner) => {
  mkdirSync(join(root, "local/state"), { recursive: true });
  writeFileSync(lock(), owner);
  expect(await alone(root, async () => "next")).toBe("next");
  expect(readdirSync(join(root, "local/state"))).toEqual([]);
});

it.each([null, ...STOPPED])(
  "lets one command in when many start together (lock of before: %j)",
  async (owner) => {
    mkdirSync(join(root, "local/state"), { recursive: true });
    if (owner !== null) writeFileSync(lock(), owner);
    const program = `
      import { appendFileSync } from "node:fs";
      import { alone } from ${JSON.stringify(new URL("../../cli/src/server/lock.ts", import.meta.url).href)};
      const [root, start] = process.argv.slice(1);
      while (Date.now() < Number(start));
      await alone(root, async () => {
        appendFileSync(root + "/entered", "x");
        await new Promise((resolve) => setTimeout(resolve, 500));
      }).catch(() => undefined);`;
    const start = String(Date.now() + 1000);
    const run = () =>
      new Promise((resolve) => {
        const args = ["--input-type=module", "--eval", program, root, start];
        spawn(process.execPath, args, { stdio: "ignore" }).once("close", resolve);
      });
    await Promise.all(Array.from({ length: 8 }, run));
    expect(readFileSync(join(root, "entered"), "utf8")).toBe("x");
  },
  15_000,
);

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
