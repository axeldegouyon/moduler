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
import {
  ContainerBackend,
  type ContentFile,
  filesToRead,
  filesToWrite,
  LocalBackend,
  removalOf,
} from "../../cli/src/server/backend.ts";
import { ProcessRunner, type RunOptions } from "../../cli/src/server/runner.ts";

let root: string;
const at = (path: string) => join(root, path);
const write = (path: string, text: string) => {
  mkdirSync(join(at(path), ".."), { recursive: true });
  writeFileSync(at(path), text);
};
/** What the container received: the paths in the archive. */
let received: string[];
/** Stands for the containers of the store. */
const stack = {
  command: vi.fn(async () => undefined),
  importFiles: vi.fn(async (archive: string, _files: readonly ContentFile[]) => {
    const list = execFileSync("tar", ["-t", "-v", "-f", archive], { encoding: "utf8" });
    // Files, not links to them, which would lead nowhere in the container.
    expect(list).not.toMatch(/^l/m);
    received = execFileSync("tar", ["-t", "-f", archive], { encoding: "utf8" }).trim().split("\n");
  }),
  exportFiles: vi.fn(async (archive: string, files: readonly ContentFile[]) => {
    for (const { path } of files) {
      write(`elsewhere/${path}`, `"${path}"`);
      write(`elsewhere/${path.replace(".json", "-pictures")}/mug.webp`, "a picture");
    }
    execFileSync("tar", ["-c", "-f", archive, "-C", at("elsewhere"), "0", "1"]);
  }),
};
const onServer = () => new ContainerBackend(root, new ProcessRunner(root), stack);
const product = (path: string): ContentFile => ({ type: "product", path });

beforeEach(() => {
  vi.clearAllMocks();
  root = mkdtempSync(join(tmpdir(), "backend-"));
});
afterEach(() => rmSync(root, { recursive: true }));

describe("on a server", () => {
  it("gives the store each file and its pictures, and nothing else of the folder", async () => {
    const images = [
      ...["images/mug.webp", "./images/mug.webp", "https://example.com/a.webp"],
      ...["images/missing.webp", "../secret.webp", at("secret.webp"), ".", "images", 3, null],
    ];
    write("a/shop.json", JSON.stringify({ products: [{ images }, { images: "x" }, null] }));
    write("b/shop.json", JSON.stringify({ pictures: [{ file: "hero.webp" }, { file: 3 }] }));
    for (const path of ["a/images/mug", "a/images/other", "b/hero", "a/hero", "secret"]) {
      write(`${path}.webp`, path);
    }
    const files = filesToRead([
      product(at("a/shop.json")),
      { type: "page", path: at("b/shop.json") },
    ]);
    await onServer().import(files);
    expect(received.filter((path) => !path.endsWith("/")).sort()).toEqual([
      ...["0/images/mug.webp", "0/shop.json", "1/hero.webp", "1/shop.json"],
    ]);
    expect(stack.importFiles).toHaveBeenCalledWith(expect.any(String), [
      product("0/shop.json"),
      { type: "page", path: "1/shop.json" },
    ]);
    expect(readdirSync(at("local/state/work"))).toEqual([]);
  });

  it("writes new files with their pictures, each one in its folder", async () => {
    const files = [product(at("one/shop.json")), product(at("two/shop.json"))];
    await onServer().export(filesToWrite(files));
    expect(readFileSync(at("one/shop.json"), "utf8")).toBe('"0/shop.json"');
    expect(readFileSync(at("two/shop.json"), "utf8")).toBe('"1/shop.json"');
    expect(existsSync(at("two/shop-pictures/mug.webp"))).toBe(true);
    expect(readdirSync(at("local/state/work"))).toEqual([]);
  });
});

it("gives a command to the backend of this folder, out of sight of the other users", async () => {
  const run = vi.fn(async (_command: readonly string[], _options?: RunOptions) => "");
  const backend = new LocalBackend({ run });
  const accounts = ["ada@example.com"];
  const nothing = { products: [], categories: [], pages: [] };
  await backend.run({ action: "remove", ...nothing, accounts, isErased: true });
  await backend.import([product("/tmp/shop.json")]);
  await backend.export([product("/tmp/copy.json")]);
  const script = "npm run --silent --workspace core command";
  expect(run.mock.calls.map(([command]) => command.join(" "))).toEqual([script, script, script]);
  const given = run.mock.calls.map(([, options]) => JSON.parse(options!.env!.STORE_COMMAND!));
  expect(given).toEqual([
    { action: "remove", ...nothing, accounts, isErased: true },
    { action: "import", files: [product("/tmp/shop.json")] },
    { action: "export", files: [product("/tmp/copy.json")] },
  ]);
});

it("runs the remove scripts of what keeps its data apart from the others", () => {
  const [kept, gone] = ["local/modules/email-own", "local/themes/dune"] as [string, string];
  expect(removalOf([])).toEqual([]);
  expect(
    removalOf([
      { folder: gone, keepsData: false },
      { folder: kept, keepsData: true },
    ]),
  ).toEqual([
    { action: "remove-packages", folders: [kept], keepsData: true },
    { action: "remove-packages", folders: [gone], keepsData: false },
  ]);
});

describe("the files of a command", () => {
  it("are found from the folder of the operator, or from their home", () => {
    const files = [product("no-such.json"), product("~/no-such.json")];
    expect(filesToWrite(files).map(({ path }) => path)).toEqual([
      join(process.cwd(), "no-such.json"),
      join(homedir(), "no-such.json"),
    ]);
  });

  it("are checked before anything starts", () => {
    write("shop.json", "{");
    expect(() => filesToRead([product("missing.json")])).toThrow("no file missing.json");
    expect(() => filesToRead([product("shop.csv")])).toThrow(".json");
    expect(() => filesToRead([product(at("shop.json"))])).toThrow("not a valid JSON file");
    expect(() => filesToWrite([product("shop")])).toThrow(".json");
    expect(() => filesToWrite([product(at("shop.json"))])).toThrow("exists already");
    const twice = [product(at("new.json")), { type: "page" as const, path: at("new.json") }];
    expect(() => filesToWrite(twice)).toThrow("exists already");
  });
});
