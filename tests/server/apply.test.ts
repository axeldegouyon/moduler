import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyFolders, type ApplyState } from "../../cli/src/server/applier.ts";
import { applyRequests } from "../../cli/src/server/apply.ts";
import { alone } from "../../cli/src/server/lock.ts";
import { stateFile } from "../../cli/src/store/paths.ts";
import type { Runner } from "../../cli/src/server/runner.ts";

const NAME = "@moduler/module-email-post";
let root: string;
const state = () => JSON.parse(readFileSync(stateFile(root), "utf8")) as ApplyState;
const ask = (request: object) =>
  writeFileSync(join(applyFolders(root).requests, "1.json"), JSON.stringify(request));

/** An npm that has one package, without a signature. */
const runner: Runner = {
  async run([program, action, ...args]) {
    if (program !== "npm") return "";
    if (action === "pack") writeFileSync(join(args.at(-1)!, "a.tgz"), "not signed");
    return JSON.stringify({ version: "1.0.0", time: { "1.0.0": "2026-12-01T00:00:00.000Z" } });
  },
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "store-"));
  applyFolders(root);
  // npm just said what it has, so that nobody asks it for the list.
  const checkedAt = new Date().toISOString();
  writeFileSync(stateFile(root), JSON.stringify({ checkedAt, packages: [] }));
  writeFileSync(join(root, "local/.env"), "STORE_ADDRESS=shop.example.com\n");
  vi.spyOn(console, "log").mockReturnValue();
  vi.spyOn(console, "error").mockReturnValue();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  rmSync(root, { recursive: true });
});

it("does what the admin asked for, after the command that works on the store", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"], shouldAdvanceTime: true, advanceTimeDelta: 500 });
  ask({ id: "one", action: "automatic", isOn: true });
  const command = alone(root, async () => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    expect(state().isAutomatic).toBeUndefined();
  });
  await Promise.all([command, applyRequests(root, { runner })]);
  expect(state().isAutomatic).toBe(true);
  expect(readdirSync(applyFolders(root).requests)).toEqual([]);
});

it("refuses a package that npm did not sign, unless the operator accepts it", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ keys: [] }));
  const lastLine = async (isUnsignedAllowed?: boolean) => {
    ask({ id: "one", action: "change", tasks: [{ action: "install", name: NAME }] });
    await applyRequests(root, { runner, isUnsignedAllowed });
    expect(state().job?.status).toBe("failed");
    return state().job?.lines.at(-1);
  };
  expect(await lastLine()).toBe(`${NAME} 1.0.0 is not signed by npm.`);
  // The runner unpacks nothing, so the change stops right after the signature.
  expect(await lastLine(true)).not.toContain("signed");
});
