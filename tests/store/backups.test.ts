import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Backups, readBackup } from "../../cli/src/store/backups.ts";
import { ProcessRunner } from "../../cli/src/server/runner.ts";

let root: string;
const folder = () => join(root, "local/backups");
const names = () => readdirSync(folder()).sort();
/** Stands for the container, which writes the data. */
const stack = {
  export: vi.fn(async (file: string, first: string, _withUploads: boolean) => {
    expect(existsSync(first)).toBe(true);
    writeFileSync(file, "data", { mode: 0o600 });
  }),
};
const backups = () => new Backups(root, new ProcessRunner(root), () => undefined);
const copy = () => join(root, "copy");

beforeEach(() => {
  vi.clearAllMocks();
  root = mkdtempSync(join(tmpdir(), "backups-"));
  mkdirSync(join(copy(), "code/local"), { recursive: true });
  writeFileSync(join(copy(), "env"), "A=1\n");
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(root, { recursive: true });
});

describe("a backup", () => {
  it("goes where the operator says, or in the folder of the store", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T10:20:30.400Z") });
    const name = await backups().save(copy(), stack);
    expect(name).toBe("local/backups/2026-12-28T10-20-30.zip");
    expect(statSync(join(root, name)).mode & 0o777).toBe(0o600);
    expect(stack.export).toHaveBeenLastCalledWith(
      ...[expect.any(String), expect.any(String), true],
    );
    const path = join(root, "disk/shop.zip");
    expect(await backups().save(copy(), stack, { path })).toBe(path);
    expect(existsSync(path)).toBe(true);
    await expect(backups().save(copy(), stack, { path })).rejects.toThrow("exists already");
    await expect(backups().save(copy(), stack, { path: "shop.tar" })).rejects.toThrow(".zip");
    expect(readdirSync(copy()).sort()).toEqual(["code", "env"]);
  });

  it("leaves nothing behind when it fails", async () => {
    stack.export.mockImplementationOnce(async (file) => {
      writeFileSync(file, "half");
      throw new Error("no more space");
    });
    await expect(backups().save(copy(), stack)).rejects.toThrow("no more space");
    expect(names()).toEqual([]);
  });

  it("stays, unless a command made it by itself: only the last three do", async () => {
    mkdirSync(folder(), { recursive: true });
    const kept = ["2020-01-01T00-00-00.zip", "2020-01-02T00-00-00-restore.zip", "mine.zip"];
    const old = [1, 2, 3].map((day) => `2020-01-0${day}T00-00-00-update.zip`);
    for (const name of [...kept, ...old]) writeFileSync(join(folder(), name), "");
    await backups().save(copy(), stack, { reason: "update" });
    expect(stack.export).toHaveBeenLastCalledWith(
      ...[expect.any(String), expect.any(String), false],
    );
    expect(names()).toHaveLength(6);
    expect(names()).toEqual(expect.arrayContaining([...kept, ...old.slice(1)]));
  });

  it("is found by its path; without one, it is the last one that a person made", () => {
    expect(() => backups().find()).toThrow("There is no backup");
    const [person, command] = ["2026-01-02T00-00-00.zip", "2026-03-02T00-00-00-restore.zip"];
    for (const name of ["2026-01-01T00-00-00.zip", person, command, "own.zip"]) {
      writeFileSync(join(folder(), name), "");
    }
    expect(backups().find()).toBe(join(folder(), person));
    expect(backups().find(join(folder(), command))).toBe(join(folder(), command));
    expect(() => backups().find("lost.zip")).toThrow(command);
  });
});

describe("what a backup starts with", () => {
  const zip = (files: Record<string, string>) => {
    const path = join(root, "backup.zip");
    const entries = Object.entries(files).map(([name, text]) => [name, strToU8(text)]);
    writeFileSync(path, zipSync(Object.fromEntries(entries) as Record<string, Uint8Array>));
    return path;
  };
  const read = (files: Record<string, string>) => {
    const to = mkdtempSync(join(root, "to-"));
    return readBackup(zip(files), to).then((env) => ({ env, to }));
  };

  it("is read without the data that follows", async () => {
    const theme = "export default 1;\n".repeat(20_000);
    const files = { env: "A=1\n", "code/local/themes/a/index.ts": theme, "code/empty": "" };
    const { env, to } = await read({ ...files, "database.dump": "data", "uploads/a.webp": "x" });
    expect(env.get("A")).toBe("1");
    expect(readFileSync(join(to, "code/local/themes/a/index.ts"), "utf8")).toBe(theme);
    expect(readdirSync(to).sort()).toEqual(["code", "env"]);
  });

  it("gives code that the containers can read, and variables that they cannot", async () => {
    const { to } = await read({ env: "A=1\n", "code/local/modules/a/package.json": "{}" });
    const modeOf = (path: string) => statSync(join(to, path)).mode & 0o777;
    expect(["env", "code/local/modules/a/package.json"].map(modeOf)).toEqual([0o600, 0o644]);
  });

  it.each([
    ["another archive", { "photo.webp": "x" }],
    ["one without variables", { "code/a": "x" }],
  ])("is not in %s", async (_name, files) => {
    await expect(read(files as unknown as Record<string, string>)).rejects.toThrow("is no backup");
  });

  it("never leaves its folder", async () => {
    await expect(read({ env: "", "code/../../../stolen": "x" })).rejects.toThrow("is not safe");
    expect(existsSync(join(root, "stolen"))).toBe(false);
  });

  it("is not in a file that is no archive", async () => {
    const to = mkdtempSync(join(root, "to-"));
    writeFileSync(join(root, "text.zip"), "no archive");
    await expect(readBackup(join(root, "text.zip"), to)).rejects.toThrow("is no backup");
  });
});
