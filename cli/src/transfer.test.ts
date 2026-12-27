import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProcessRunner } from "./runner.ts";
import { Transfer } from "./transfer.ts";

let root: string;
const at = (path: string) => join(root, path);
const write = (path: string, text: string) => {
  mkdirSync(join(at(path), ".."), { recursive: true });
  writeFileSync(at(path), text);
};
/** What the container received: the paths in the archive. */
let received: string[];
/** Stands for the containers of the store. */
const containers = {
  importFile: vi.fn(async (archive: string) => {
    received = execFileSync("tar", ["-t", "-f", archive], { encoding: "utf8" }).trim().split("\n");
  }),
  exportFile: vi.fn(async (archive: string, name: string) => {
    write("elsewhere/shop-pictures/mug.webp", "a picture");
    write(`elsewhere/${name}`, "{}");
    execFileSync("tar", ["-c", "-f", archive, "-C", at("elsewhere"), name, "shop-pictures"]);
  }),
};
const onServer = () => new Transfer(root, new ProcessRunner(root), containers, () => undefined);

beforeEach(() => {
  vi.clearAllMocks();
  root = mkdtempSync(join(tmpdir(), "transfer-"));
});
afterEach(() => rmSync(root, { recursive: true }));

describe("on a server", () => {
  it("gives the store the file and its pictures, and nothing else of the folder", async () => {
    const data = {
      products: [
        { images: ["images/mug.webp", "https://example.com/a.webp", "images/missing.webp"] },
        { images: ["../secret.webp"] },
        {},
      ],
      pictures: [{ file: "images/hero.webp" }, { file: 3 }],
    };
    write("local/shop.json", JSON.stringify(data));
    write("secret.webp", "x");
    for (const name of ["mug", "hero", "other"]) write(`local/images/${name}.webp`, name);
    await onServer().import(at("local/shop.json"), "product");
    expect(received).toEqual(["shop.json", "images/mug.webp", "images/hero.webp"]);
    expect(containers.importFile).toHaveBeenCalledWith(expect.any(String), "shop.json", "product");
    expect(readdirSync(at(".store"))).toEqual([]);
  });

  it("writes a new file and its pictures, and never replaces one", async () => {
    await onServer().export(at("saved/shop.json"), "page");
    expect(readFileSync(at("saved/shop.json"), "utf8")).toBe("{}");
    expect(existsSync(at("saved/shop-pictures/mug.webp"))).toBe(true);
    expect(readdirSync(at(".store"))).toEqual([]);
    await expect(onServer().export(at("saved/shop.json"))).rejects.toThrow("exists already");
    expect(containers.exportFile).toHaveBeenCalledTimes(1);
  });

  it("says what is wrong with the file before it starts anything", async () => {
    await expect(onServer().import("missing.json")).rejects.toThrow("no file missing.json");
    await expect(onServer().import("shop.csv")).rejects.toThrow(".json");
    await expect(onServer().export("shop")).rejects.toThrow(".json");
    write("shop.json", "{");
    await expect(onServer().import(at("shop.json"))).rejects.toThrow("not a valid JSON file");
    write("list.json", "null");
    await onServer().import(at("list.json"));
    expect(received).toEqual(["list.json"]);
  });
});

it("uses the backend of this folder on the computer of a developer", async () => {
  const run = vi.fn(async (_command: readonly string[]) => "");
  const transfer = new Transfer(root, { run }, null, () => undefined);
  write("shop.json", "{}");
  await transfer.import(at("shop.json"));
  await transfer.export(at("copy.json"), "customer");
  const start = "npm exec --no --workspace backend -- medusa exec ./src/scripts/";
  expect(run.mock.calls.map(([command]) => command.join(" "))).toEqual([
    `${start}import.ts ${at("shop.json")}`,
    `${start}export.ts ${at("copy.json")} customer`,
  ]);
});

it("finds a file from the folder of the operator, or from their home", async () => {
  const run = vi.fn(async (_command: readonly string[]) => "");
  const transfer = new Transfer(root, { run }, null, () => undefined);
  await transfer.export("no-such-file.json");
  await transfer.export("~/no-such-file.json");
  expect(run.mock.calls.map(([command]) => command.at(-1))).toEqual([
    join(process.cwd(), "no-such-file.json"),
    join(homedir(), "no-such-file.json"),
  ]);
});
