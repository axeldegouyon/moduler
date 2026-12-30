import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { pack, unpack } from "../../cli/src/packages/archive.ts";
import { packed, type Sample, sampleFolder } from "../testing.ts";

const THEME = {
  ...{ "src/index.ts": null, "src/server.ts": null, "src/install.ts": null, "src/remove.ts": null },
  ...{ "index.ts": "", "theme.css": "", "email/index.ts": "", "content/index.ts": "" },
  ...{ "install.ts": "", "remove.ts": "" },
};

/** Change the files of a good archive, as somebody who did not use `pack` can. */
function rewritten(changes: Record<string, string>, top = "") {
  const files = Object.entries(unzipSync(packed().content)).map(([path, bytes]) => [
    path.replace(/^[^/]+\//, top),
    bytes,
  ]);
  const added = Object.entries(changes).map(([path, text]) => [path, strToU8(text)]);
  return zipSync(Object.fromEntries([...files, ...added]) as Record<string, Uint8Array>);
}

describe("an archive", () => {
  it("holds the files of the author, without those of their computer", () => {
    const folder = sampleFolder({
      name: "@someone/module-email-own",
      files: {
        ".env.example": "EMAIL_OWN_KEY=<random>\n# EMAIL_OWN_PLACE=eu\n",
        ".env": "EMAIL_OWN_KEY=secret\n",
        ".gitignore": "*\n",
        "node_modules/a/index.js": "",
        "src/parts/a.test.ts": "",
      },
    });
    const { file, content } = pack(folder);
    expect(file).toBe("module-email-own-1.0.0.zip");
    const { name, version, files } = unpack(content);
    expect([name, version]).toEqual(["@someone/module-email-own", "1.0.0"]);
    expect(Object.keys(files).sort()).toEqual([
      ...[".env.example", "package.json", "src/index.ts", "src/install.ts"],
      ...["src/parts/a.test.ts", "src/remove.ts", "src/server.ts"],
    ]);
    expect(Buffer.from(pack(folder).content)).toEqual(Buffer.from(content));
    rmSync(folder, { recursive: true });
    expect(packed({ name: "theme-dune", files: THEME }).file).toBe("theme-dune-1.0.0.zip");
  });

  it("can have a folder at its top or not, and what macOS adds", () => {
    expect(unpack(rewritten({})).name).toBe("module-email-own");
    const mac = rewritten({ "__MACOSX/own/._index.ts": "x", "own/.DS_Store": "x" }, "own/");
    expect(Object.keys(unpack(mac).files)).toHaveLength(5);
  });

  it.each<[string, Sample, string]>([
    ["the scope of Moduler", { name: "@moduler/module-email-own" }, "scope of Moduler"],
    ["another kind of name", { name: "email-own" }, "must be like module-email-post"],
    ["a family without a name", { name: "module-email" }, '"email" is a name of Moduler'],
    ["the name of the core", { name: "module-core" }, '"core" is a name of Moduler'],
    ["the name of no module", { name: "module-email-none" }, "name of Moduler"],
    ["no version", { version: "latest" }, "is no version"],
    ["no script", { files: { "src/remove.ts": null } }, "src/remove.ts is missing"],
    ["nothing that runs", { files: { "src/server.ts": null } }, "src/admin.tsx is missing"],
    ["a theme without a design", { name: "theme-a", files: { "index.ts": "" } }, "theme.css"],
    ["no version of the store", { manifest: { peerDependencies: {} } }, "@moduler/sdk"],
    ["a package from Git", { manifest: { dependencies: { a: "someone/a" } } }, "a must be a ver"],
    [
      "a package from an address",
      { manifest: { optionalDependencies: { a: "https://example.com/a.tgz" } } },
      "a must be a version",
    ],
    ["a package under another name", { manifest: { dependencies: { a: "npm:b@1" } } }, "a must be"],
    ["packages of its own", { manifest: { bundleDependencies: ["a"] } }, "bundleDependencies"],
    [
      "a secret of the store",
      { files: { ".env.example": "MODULER_SIGNING_SECRET=x" } },
      "EMAIL_OWN_",
    ],
    ["a file with a strange name", { files: { "src/a:b.ts": "" } }, '"src/a:b.ts" cannot'],
  ])("is refused with %s", (_name, sample, message) => {
    expect(() => packed(sample)).toThrow(message);
  });

  it("names every problem at once", () => {
    const sample = { version: "x", files: { "src/install.ts": null, "src/remove.ts": null } };
    expect(() => packed(sample)).toThrow(/is no version(.|\n)*install\.ts(.|\n)*remove\.ts/);
  });

  it.each([
    "../../evil.ts",
    "/etc/evil",
    "src/../../evil.ts",
    "src\\..\\evil.ts",
    "C:/evil.ts",
    "src/node_modules/a/index.js",
    ".npmrc",
    ".env",
    ".archive.json",
    "SRC/INDEX.TS",
    "src/a. ",
  ])("cannot write %j in a store", (path) => {
    expect(() => unpack(rewritten({ [path]: "x" }))).toThrow("cannot be in a package");
  });

  it("is refused when it is something else, damaged or too large", () => {
    expect(() => unpack(strToU8("text"))).toThrow("no .zip archive");
    expect(() => unpack(packed().content.slice(0, 300))).toThrow("no .zip archive");
    expect(() => unpack(zipSync({ "a/b.txt": strToU8("x") }))).toThrow("no package.json");
    expect(() => unpack(rewritten({ "package.json": "[]" }))).toThrow("no package.json");
    // Small when it is packed, and larger than what is accepted once it is not.
    const bomb = zipSync({ "package.json": new Uint8Array(51_000_000) });
    expect(bomb.length).toBeLessThan(100_000);
    expect(() => unpack(bomb)).toThrow("too large");
    const many = Array.from({ length: 2001 }, (_, index) => [`${index}.ts`, new Uint8Array()]);
    expect(() => unpack(zipSync(Object.fromEntries(many)))).toThrow("too large");
    expect(() => unpack(new Uint8Array(10_000_001))).toThrow("too large");
  });

  it("does not follow the links of a folder", () => {
    const folder = sampleFolder({});
    mkdirSync(join(folder, "parts"));
    writeFileSync(join(folder, "parts/a.ts"), "");
    symlinkSync("/etc/passwd", join(folder, "src/link.ts"));
    expect(() => pack(folder)).toThrow("src/link.ts is a link");
    rmSync(folder, { recursive: true });
    expect(() => pack(folder)).toThrow("no package.json");
  });
});
