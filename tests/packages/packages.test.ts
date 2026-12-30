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
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CommandError } from "../../cli/src/errors.ts";
import {
  familyOf,
  flagOf,
  isPackageName,
  packageOf,
} from "../../cli/src/packages/package-names.ts";
import { type PackageAction, Packages, type PackageTask } from "../../cli/src/packages/packages.ts";
import type { Runner } from "../../cli/src/server/runner.ts";
import { packed } from "../testing.ts";

const POST = "@moduler/module-email-post";
const PIGEON = "@moduler/module-email-pigeon";
const LINEN = "@moduler/theme-linen";
const POST_FILE = "local/modules/email-post/src/index.ts";

interface Release {
  /** The version of Moduler that it needs. */
  config: string;
  code: string;
}
let root: string;
/** What npm has: the versions of each package. */
let published: Record<string, Record<string, Release>>;
/** Whether npm refuses the packages together. */
let hasConflict: boolean;
/** Whether npm does not answer. */
let isOffline: boolean;
/** What Git says of the folders. */
let status: string;
const messages: string[] = [];
const commands: string[] = [];

const write = (path: string, text: string) => {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
};
const read = (path: string) => readFileSync(join(root, path), "utf8");
const storeRuns = (version: string) =>
  write(
    "package-lock.json",
    JSON.stringify({
      packages: {
        "": { version: "9.9.9" },
        "node_modules/@moduler/sdk": { version },
        "node_modules/x/node_modules/@moduler/sdk": { version: "0.0.1" },
      },
    }),
  );

/** Pack a package, as npm does. */
function pack(spec: string, folder: string): void {
  const at = spec.lastIndexOf("@");
  const [name, version] = [spec.slice(0, at), spec.slice(at + 1)];
  const release = published[name]?.[version];
  if (!release) throw new CommandError("E404");
  const about = {
    ...{ name, version, scripts: { test: "x" }, devDependencies: { vitest: "1" } },
    peerDependencies: { "@moduler/sdk": release.config },
  };
  const source = mkdtempSync(join(tmpdir(), "published-"));
  mkdirSync(join(source, "package/src"), { recursive: true });
  writeFileSync(join(source, "package/package.json"), JSON.stringify(about));
  writeFileSync(join(source, "package/src/index.ts"), release.code);
  execFileSync("tar", ["-czf", join(folder, "a.tgz"), "-C", source, "package"]);
  rmSync(source, { recursive: true });
}

/** Stands for npm and Git, and runs the real tar. */
const runner: Runner = {
  async run([program, ...args]) {
    commands.push([program, ...args].join(" "));
    if (program === "git") return status;
    if (program === "tar") execFileSync("tar", args);
    if (program !== "npm") return "";
    const [action, spec = ""] = args;
    if (action === "install" && hasConflict) throw new CommandError("ERESOLVE");
    if (action === "pack") pack(spec, args.at(-1)!);
    if (action === "search") {
      if (isOffline) throw new CommandError("no network");
      return JSON.stringify(Object.keys(published).map((name) => ({ name, description: "Post" })));
    }
    if (action !== "view") return "";
    if (args.includes("time")) return JSON.stringify({ time: {} });
    const releases = Object.entries(published[spec.slice(0, spec.lastIndexOf("@"))] ?? {});
    if (releases.length === 0) throw new CommandError("E404");
    const list = releases.map(([version, { config }]) => ({
      version,
      peerDependencies: { "@moduler/sdk": config },
    }));
    return JSON.stringify(list.length === 1 ? list[0] : list);
  },
};
const to = (action: PackageAction, ...sources: PackageTask["source"][]): PackageTask[] =>
  sources.map((source) => ({ action, source }));
const packages = () => new Packages(root, runner, (line) => messages.push(line));
const states = () =>
  packages()
    .list()
    .map(({ folder, version, state }) => [folder, version, state]);
const release = (code: string, config = "^1.0.0"): Release => ({
  config,
  code: `export default ${code};\n`,
});

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "store-"));
  published = {
    [POST]: { "1.0.0": release("1") },
    [PIGEON]: { "1.0.0": release("'coo'") },
    [LINEN]: { "1.0.0": release("'linen'") },
  };
  hasConflict = false;
  isOffline = false;
  status = "";
  messages.length = 0;
  commands.length = 0;
  storeRuns("1.0.0");
});
afterEach(() => rmSync(root, { recursive: true }));

describe("the themes and the modules of a store", () => {
  it("tells their names from the id of a commit", () => {
    expect(["theme-linen", "module-payment-stripe", POST].map(isPackageName)).not.toContain(false);
    expect(["a".repeat(40), "linen", "module-../x", ""].map(isPackageName)).not.toContain(true);
  });

  it("are named by the flags, with or without their kind", () => {
    const stripe = "@moduler/module-payment-stripe";
    for (const text of ["payment-stripe", "module-payment-stripe", stripe]) {
      expect(packageOf("module", text)).toBe(stripe);
    }
    expect(packageOf("theme", "linen")).toBe(LINEN);
    expect(packageOf("module", "@someone/email-own")).toBe("@someone/module-email-own");
    expect([stripe, LINEN, "@someone/module-email-own"].map(flagOf)).toEqual([
      ...["--module payment-stripe", "--theme linen", "--module @someone/email-own"],
    ]);
    expect(() => packageOf("module", "theme-linen")).toThrow("name it with --theme");
    expect(() => packageOf("theme", "module-payment-stripe")).toThrow("name it with --module");
    // A module that adds something to the store has a name of its own.
    expect(packageOf("module", "reviews")).toBe("@moduler/module-reviews");
    expect(
      ["reviews", "gift-cards", "payment-post", "email"].map((name) =>
        familyOf(`local/modules/${name}`),
      ),
    ).toEqual([...["feature", "feature", "payment", "feature"]]);
    for (const text of ["", "../x", "--registry=x", "payment-stripe@1.0.0"]) {
      expect(() => packageOf("module", text)).toThrow(CommandError);
    }
  });

  it("changes in every way at once, and tells whose data goes", async () => {
    await packages().change(to("install", "module-email-post", "theme-linen"));
    published[LINEN]!["1.1.0"] = release("'later'");
    commands.length = 0;
    const change = await packages().prepare([
      { action: "remove", source: POST, withData: true },
      { action: "install", source: PIGEON },
      { action: "update", source: LINEN },
    ]);
    expect(change.removed).toEqual([{ folder: "local/modules/email-post", keepsData: false }]);
    await change.apply();
    change.dispose();
    expect(states()).toEqual([
      ["local/modules/email-pigeon", "1.0.0", "installed"],
      ["local/themes/linen", "1.1.0", "installed"],
    ]);
    expect(commands.filter((line) => line.startsWith("npm install"))).toHaveLength(1);
  });

  it("installs several at once, without what only their authors need", async () => {
    expect(await packages().change(to("install", "module-email-post", "theme-linen"))).toBe(true);
    expect(read(POST_FILE)).toBe("export default 1;\n");
    expect(JSON.parse(read("local/modules/email-post/package.json"))).toEqual({
      ...{ name: POST, version: "1.0.0" },
      peerDependencies: { "@moduler/sdk": "^1.0.0" },
    });
    expect(states()).toEqual([
      ["local/modules/email-post", "1.0.0", "installed"],
      ["local/themes/linen", "1.0.0", "installed"],
    ]);
    expect(commands.filter((line) => line.startsWith("npm install"))).toHaveLength(1);
    expect(readdirSync(join(root, "local/state/work"))).toEqual([]);
    await expect(packages().change(to("install", "module-email-post"))).rejects.toThrow(
      "./moduler update --module email-post",
    );
  });

  it("keeps what it downloads out of Git, unless the store wants it there", async () => {
    await packages().change(
      to("install", "module-email-post", "module-email-pigeon", "theme-linen"),
    );
    expect(read("local/modules/email-post/.gitignore")).toMatch(/^\*$/m);
    expect(packages().isIgnored("local/themes/linen")).toBe(true);
    rmSync(join(root, "local/modules/email-post/.gitignore"));
    published[POST]!["1.1.0"] = release("2");
    published[PIGEON]!["1.1.0"] = release("2");
    await packages().change(to("update", "module-email-post", "module-email-pigeon"));
    expect(existsSync(join(root, "local/modules/email-post/.gitignore"))).toBe(false);
    expect(existsSync(join(root, "local/modules/email-pigeon/.gitignore"))).toBe(true);
  });

  it("updates to the last version that goes with the store", async () => {
    await packages().change(to("install", "module-email-post"));
    expect(await packages().change(to("update", "module-email-post"))).toBe(false);
    expect(messages.at(-1)).toBe(`${POST} 1.0.0 is the last version for this store`);
    published[POST]!["1.1.0"] = release("2");
    published[POST]!["2.0.0"] = release("3", "^2.0.0");
    expect(await packages().change(to("update", "module-email-post"))).toBe(true);
    expect(read(POST_FILE)).toBe("export default 2;\n");
    expect(messages.join()).toContain(`${POST} 2.0.0 needs a later store`);
    storeRuns("0.9.0");
    await expect(packages().change(to("update", "module-email-post"))).rejects.toThrow(
      "needs a later store",
    );
    await expect(packages().change(to("update", "theme-linen"))).rejects.toThrow(
      "./moduler add --theme linen",
    );
  });

  it("removes one", async () => {
    await packages().change(to("install", "module-email-post", "module-email-pigeon"));
    await packages().change(to("remove", "module-email-post"));
    expect(states()).toEqual([["local/modules/email-pigeon", "1.0.0", "installed"]]);
    expect(messages.at(-1)).toBe("local/modules/email-post is removed");
  });

  it("never erases what the store wrote", async () => {
    await packages().change(to("install", "module-email-post"));
    published[POST]!["1.1.0"] = release("2");
    write(POST_FILE, "export default 'mine';\n");
    for (const action of ["update", "remove"] as const) {
      await expect(packages().change(to(action, "module-email-post"))).rejects.toThrow(
        "was changed in this store",
      );
    }
    const lenient = await packages().prepare(to("update", "module-email-post"), true);
    expect(lenient.folders).toEqual([]);
    lenient.dispose();
    expect(read(POST_FILE)).toContain("mine");
    // Git may write other line ends on Windows, which changes nothing.
    write(POST_FILE, "export default 1;\r\n");
    expect(await packages().change(to("update", "module-email-post"))).toBe(true);

    write(
      "local/modules/email-pigeon/package.json",
      JSON.stringify({ name: "mine", version: "0.1.0" }),
    );
    expect(states().at(0)).toEqual(["local/modules/email-pigeon", "0.1.0", "own"]);
    await expect(packages().change(to("remove", "module-email-pigeon"))).rejects.toThrow(
      "belongs to this store",
    );
  });

  it("does not guess when npm lost the version of the store", async () => {
    await packages().change(to("install", "module-email-post"));
    published[POST] = { "1.1.0": release("2") };
    await expect(packages().change(to("update", "module-email-post"))).rejects.toThrow(
      "tells whether this store changed it",
    );
  });

  it("changes all of them or none", async () => {
    await packages().change(to("install", "module-email-post"));
    published[POST]!["1.1.0"] = release("2");
    const lock = read("package-lock.json");
    hasConflict = true;
    await expect(packages().change(to("update", "module-email-post"))).rejects.toThrow(
      "nothing was changed",
    );
    await expect(packages().change(to("install", "module-email-pigeon"))).rejects.toThrow(
      "nothing was changed",
    );
    hasConflict = false;
    await expect(
      packages().change(to("install", "module-email-pigeon", "module-email-lost")),
    ).rejects.toThrow("E404");
    expect(states()).toEqual([["local/modules/email-post", "1.0.0", "installed"]]);
    expect(read("package-lock.json")).toBe(lock);
    expect(readdirSync(join(root, "local/state/work"))).toEqual([]);
  });

  it("shows those of the store next to those that it could have", async () => {
    await packages().change(to("install", "module-email-post"));
    published[POST]!["1.1.0"] = release("2");
    published[LINEN]!["2.0.0"] = release("3", "^2.0.0");
    write("local/themes/mine/package.json", JSON.stringify({ name: "mine", version: "0.1.0" }));
    const short = (list: Awaited<ReturnType<Packages["search"]>>) =>
      list.map(({ folder, version, latest, next, state }) => [
        ...[folder, version, latest, next, state],
      ]);
    const found = await packages().search();
    expect(short(found)).toEqual([
      ["local/modules/email-pigeon", null, "1.0.0", null, "available"],
      ["local/modules/email-post", "1.0.0", "1.1.0", null, "installed"],
      ["local/themes/linen", null, "1.0.0", "2.0.0", "available"],
      ["local/themes/mine", "0.1.0", null, null, "own"],
    ]);
    // Without asking npm again, the folders are read again.
    commands.length = 0;
    rmSync(join(root, "local/modules/email-post"), { recursive: true });
    rmSync(join(root, "local/themes/mine"), { recursive: true });
    expect(short(packages().catalog(found))).toEqual([
      ["local/modules/email-pigeon", null, "1.0.0", null, "available"],
      ["local/modules/email-post", null, "1.1.0", null, "available"],
      ["local/themes/linen", null, "1.0.0", "2.0.0", "available"],
    ]);
    expect(commands).toEqual([]);
  });

  describe("from an archive", () => {
    const OWN = "local/modules/email-own";
    const add = (sample = {}) => packages().change(to("install", packed(sample).content));

    it("are installed, updated by a later archive, and removed by their name", async () => {
      expect(await add()).toBe(true);
      expect(states()).toEqual([[OWN, "1.0.0", "archive"]]);
      expect(packages().isIgnored(OWN)).toBe(true);
      // What npm would run by itself is not kept.
      expect(read(`${OWN}/package.json`)).not.toContain("postinstall");
      await expect(add()).rejects.toThrow("give a later version");
      await expect(add({ version: "0.9.0" })).rejects.toThrow("give a later version");
      await expect(packages().change(to("update", "module-email-own"))).rejects.toThrow(
        "./moduler add --module <file.zip>",
      );
      const files = { "src/server.ts": "export default 2;\n" };
      await add({ version: "1.1.0", files });
      expect(read(`${OWN}/src/server.ts`)).toBe("export default 2;\n");
      expect(states()).toEqual([[OWN, "1.1.0", "archive"]]);
      await packages().change(to("remove", "module-email-own"));
      expect(states()).toEqual([]);
    });

    it("never take the name of a package of Moduler, or of another author", async () => {
      await expect(add({ name: "module-email-post" })).rejects.toThrow("take another name");
      await expect(add({ name: "@someone/module-email-post" })).rejects.toThrow("another name");
      await add({ name: "@someone/module-email-own" });
      await expect(add({ name: "@other/module-email-own", version: "2.0.0" })).rejects.toThrow(
        "The store has another",
      );
      write("local/modules/email-mine/package.json", JSON.stringify({ name: "mine" }));
      await expect(add({ name: "module-email-mine" })).rejects.toThrow("The store has another");
      // Without npm, nobody knows the names of Moduler.
      isOffline = true;
      await expect(add({ name: "module-email-two" })).rejects.toThrow("no network");
      expect(states().map(([folder]) => folder)).toEqual(["local/modules/email-mine", OWN]);
    });

    it("must go with the store, also after an update of the store", async () => {
      const manifest = { peerDependencies: { "@moduler/sdk": "^2.0.0" } };
      await expect(add({ manifest })).rejects.toThrow("needs another version of the store");
      await add();
      const saved = join(root, "saved");
      packages().save(saved);
      packages().clear([OWN]);
      storeRuns("2.0.0");
      await expect(packages().bringBack(saved, [OWN])).rejects.toThrow("came from an archive");
    });

    it("are not touched once the store changed them", async () => {
      await add();
      write(`${OWN}/src/server.ts`, "mine\n");
      await expect(add({ version: "2.0.0" })).rejects.toThrow("was changed in this store");
      await expect(packages().change(to("remove", "module-email-own"))).rejects.toThrow(
        "was changed in this store",
      );
      expect(read(`${OWN}/src/server.ts`)).toBe("mine\n");
    });

    it("are not looked for on npm", async () => {
      await expect(packages().change(to("install", "@someone/module-email-own"))).rejects.toThrow(
        "give the .zip",
      );
      expect(commands).toEqual([]);
    });
  });

  it("refuses a package that npm did not sign, when the signature counts", async () => {
    const strict = new Packages(
      root,
      runner,
      () => undefined,
      async () => [],
    );
    await expect(strict.change(to("install", "module-email-post"))).rejects.toThrow("not signed");
    expect(states()).toEqual([]);
  });

  it("names the folders that are not as in the commit", async () => {
    status =
      "M local/modules/a/src/i\n!! local/modules/b/\n?? local/themes/c/\n D local/modules/.gitkeep";
    expect(await packages().changedHere()).toEqual([
      "local/modules/a",
      "local/modules/b",
      "local/themes/c",
    ]);
  });

  it("puts back from a copy those that are missing or older, in a version for the store", async () => {
    await packages().change(
      to("install", "module-email-post", "module-email-pigeon", "theme-linen"),
    );
    const saved = join(root, "saved");
    packages().save(saved);
    const all = ["local/modules/email-post", "local/modules/email-pigeon", "local/themes/linen"];
    packages().clear(all);
    expect(states()).toEqual([]);
    expect(packages().missingFrom(saved)).toEqual([...all].sort());
    // The new commit has a later pigeon, and the store moves to a version without post 1.0.0.
    write(
      "local/modules/email-pigeon/package.json",
      JSON.stringify({ name: PIGEON, version: "1.2.0" }),
    );
    storeRuns("2.0.0");
    published[POST]!["2.0.0"] = release("2", "^2.0.0");
    published[LINEN] = { "1.0.0": published[LINEN]!["1.0.0"]!, "2.0.0": release("2", "^2.0.0") };
    await packages().bringBack(saved, all);
    expect(states()).toEqual([
      ["local/modules/email-pigeon", "1.2.0", "installed"],
      ["local/modules/email-post", "2.0.0", "installed"],
      ["local/themes/linen", "2.0.0", "installed"],
    ]);
  });
});
