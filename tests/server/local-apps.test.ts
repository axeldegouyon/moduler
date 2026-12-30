import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runApps, type Running, stopApps } from "../../cli/src/server/local-apps.ts";

let root: string;
const messages: string[] = [];
const stop = () => stopApps(root, (line) => messages.push(line));
const files = () => readdirSync(join(root, "local/state"));

/** Apps that run until they are stopped: they then end like a program that was killed. */
function endless() {
  let end!: (isDone: boolean) => void;
  const ended = new Promise<boolean>((resolve) => (end = resolve));
  return { ended, stop: vi.fn(() => setTimeout(() => end(false), 50)) };
}
const done = (isDone: boolean): Running => ({ ended: Promise.resolve(isDone), stop: vi.fn() });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "store-"));
  messages.length = 0;
});
afterEach(() => rmSync(root, { recursive: true }));

describe("the apps on a computer", () => {
  it("stop from another terminal, which waits for their end", async () => {
    const apps = endless();
    const run = runApps(root, [() => apps]);
    expect(files()).toEqual(["running"]);
    await stop();
    expect(files()).toEqual([]);
    expect(await run).toBe(true);
    expect(apps.stop).toHaveBeenCalledTimes(1);
    expect(messages).toEqual(["The store is stopped"]);
  });

  it("do not start once the build before them is stopped, or fails", async () => {
    const start = vi.fn(() => done(true));
    const run = runApps(root, [endless, start]);
    await stop();
    expect(await run).toBe(true);
    expect(await runApps(root, [() => done(false), start])).toBe(false);
    expect(start).not.toHaveBeenCalled();
    expect(await runApps(root, [() => done(true), start])).toBe(true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(files()).toEqual([]);
  });

  it("run once at a time", async () => {
    const run = runApps(root, [endless]);
    await expect(runApps(root, [endless])).rejects.toThrow("npm stop");
    await stop();
    await run;
  });

  it.each(["running", "stopping"])("ignore what a program that crashed left (%s)", async (name) => {
    mkdirSync(join(root, "local/state"), { recursive: true });
    // No system gives a process this number.
    writeFileSync(join(root, "local/state", name), "2147483646");
    await stop();
    expect(messages).toEqual(["The store does not run"]);
    expect(await runApps(root, [() => done(true)])).toBe(true);
    expect(files()).toEqual([]);
  });
});
