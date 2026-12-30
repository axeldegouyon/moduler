import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandError } from "../../cli/src/errors.ts";
import { Applier, applyFolders, type ApplyState } from "../../cli/src/server/applier.ts";
import type { CatalogEntry } from "../../cli/src/packages/packages.ts";
import { packed } from "../testing.ts";

const NAME = "@moduler/module-email-post";
const ENTRY: CatalogEntry = {
  name: NAME,
  folder: "local/modules/email-post",
  description: "",
  version: null,
  latest: "1.0.0",
  next: null,
  state: "available",
};
let root: string;
let now: Date;
const NIGHT = "2026-12-28T03:30:00.000Z";
type Dependencies = ConstructorParameters<typeof Applier>[1];
const search = vi.fn<Dependencies["search"]>();
const catalog = vi.fn<Dependencies["catalog"]>();
const change = vi.fn<Dependencies["change"]>();
/** Each run is a new program. */
const apply = () =>
  new Applier(root, { search, catalog, change, nightAt: () => "03:30", now: () => now }).run();
const state = () =>
  JSON.parse(readFileSync(join(root, "local/state/apply/state/state.json"), "utf8")) as ApplyState;
const requests = () => join(root, "local/state/apply/requests");
const ask = (body: unknown, file = "1.json") =>
  writeFileSync(join(requests(), file), typeof body === "string" ? body : JSON.stringify(body));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "store-"));
  applyFolders(root);
  now = new Date("2026-12-27T10:00:00.000Z");
  search.mockReset().mockResolvedValue([ENTRY]);
  catalog.mockReset().mockImplementation((known) => [...known]);
  change.mockReset().mockResolvedValue();
  vi.spyOn(console, "log").mockReturnValue();
  vi.spyOn(console, "error").mockReturnValue();
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true });
});

const update = (...names: string[]) => names.map((name) => ({ action: "update", name }));
const request = (id: string, tasks: unknown) => ({ id, action: "change", tasks });

describe("the requests of the admin", () => {
  beforeEach(() => {
    // npm already said what it has, so that nothing is asked in the middle of a test.
    writeFileSync(
      join(root, "local/state/apply/state/state.json"),
      JSON.stringify({ checkedAt: now.toISOString(), packages: [ENTRY] }),
    );
  });

  it("does what the admin asks for with one build, once, and says how it went", async () => {
    change.mockImplementation(async (_tasks, _options, log) => {
      log("Building");
      expect(state().job).toMatchObject({ status: "running", lines: ["Building"] });
    });
    const installed: CatalogEntry = { ...ENTRY, version: "1.0.0", state: "installed" };
    catalog.mockReturnValue([installed]);
    const others = ["@someone/module-email-own", "theme-own"];
    ask(
      request("one", [
        { action: "install", name: NAME },
        { action: "remove", name: others[0], withData: true },
        { action: "remove", name: others[1], withData: "yes" },
      ]),
    );
    await apply();
    expect(change).toHaveBeenCalledExactlyOnceWith(
      [
        { action: "install", source: NAME, withData: false },
        { action: "remove", source: others[0], withData: true },
        { action: "remove", source: others[1], withData: false },
      ],
      { isLenient: false },
      expect.any(Function),
    );
    expect(state()).toMatchObject({
      seenAt: now.toISOString(),
      job: { id: "one", names: [NAME, ...others], status: "done", lines: ["Building"] },
      packages: [installed],
    });
    // The folders say what changed: npm is not asked for that.
    expect(search).not.toHaveBeenCalled();
    await apply();
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("does everything that waits before it stops", async () => {
    ask({ id: "one", action: "check" }, "1.json");
    ask({ id: "two", action: "automatic", isOn: true }, "2.json");
    ask(request("three", update(NAME)), "3.json");
    await apply();
    expect(search).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({ isAutomatic: true, job: { id: "three", status: "done" } });
    expect(readdirSync(requests())).toEqual([]);
  });

  it("tells the operator why it failed, and nothing about a defect", async () => {
    change.mockRejectedValueOnce(new CommandError("npm did not answer."));
    ask(request("one", update(NAME)));
    await apply();
    expect(state().job).toMatchObject({ status: "failed", lines: ["npm did not answer."] });
    change.mockRejectedValueOnce(new Error("/home/somebody/secret"));
    ask(request("two", update(NAME)));
    await apply();
    expect(state().job).toMatchObject({
      status: "failed",
      lines: ["Something unexpected happened."],
    });
  });

  it.each<[string, unknown]>([
    ["another scope", request("a", update(NAME, "@someone/module-email-post"))],
    ["an option of npm", request("a", update("--registry=http://x"))],
    ["a path", request("a", update("@moduler/module-../../x"))],
    ["another action", { id: "a", action: "deploy", tasks: update(NAME) }],
    ["another action of a package", request("a", [{ action: "pack", name: NAME }])],
    ["another id", request("../a", update(NAME))],
    ["nothing to do", request("a", [])],
    ["too much to do", request("a", update(...Array.from({ length: 51 }, () => NAME)))],
    ["something else than a task", request("a", [null])],
    ["one name instead of a list", request("a", NAME)],
    ["a path to an archive", request("a", [{ action: "install", archive: "../../a" }])],
    ["an archive to remove", request("a", [{ action: "remove", archive: "a" }])],
    ["a switch without its side", { id: "a", action: "automatic", isOn: "yes" }],
    ["something else", "null"],
    ["half a request", "{"],
    ["a long file", " ".repeat(40_000)],
  ])("ignores and deletes %s", async (_name, body) => {
    ask(body);
    await apply();
    expect(change).not.toHaveBeenCalled();
    expect(readdirSync(requests())).toEqual([]);
  });

  it("installs an archive once, and says what it holds", async () => {
    const { content } = packed({ name: "@someone/module-email-own" });
    const file = join(requests(), "one.zip");
    writeFileSync(file, content);
    ask(request("one", [{ action: "install", archive: "one" }, ...update(NAME)]));
    await apply();
    const [[first]] = change.mock.calls[0]!;
    expect(Buffer.from(first!.source as Uint8Array)).toEqual(Buffer.from(content));
    expect(state().job).toMatchObject({ names: ["@someone/module-email-own", NAME] });
    // One that just came may wait for its request.
    expect(readdirSync(requests())).toEqual(["one.zip"]);
    utimesSync(file, now, new Date(now.getTime() - 3_601_000));
    await apply();
    expect(readdirSync(requests())).toEqual([]);
  });

  it("does not read an archive that is a link", async () => {
    const target = join(root, "secret");
    writeFileSync(target, "secret");
    symlinkSync(target, join(requests(), "one.zip"));
    ask(request("one", [{ action: "install", archive: "one" }]));
    await apply();
    expect(change.mock.calls[0]![0][0]!.source).toHaveLength(0);
    expect(readFileSync(target, "utf8")).toBe("secret");
  });

  it("does not follow a link, and leaves a request that is being written", async () => {
    const target = join(root, "target.json");
    writeFileSync(target, JSON.stringify(request("a", update(NAME))));
    symlinkSync(target, join(requests(), "1.json"));
    ask("{", "2");
    await apply();
    expect(change).not.toHaveBeenCalled();
    expect(existsSync(target)).toBe(true);
    expect(readdirSync(requests())).toEqual(["2"]);
  });

  it("says that it is still there during a job, and that a job was stopped", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    change.mockReturnValue(new Promise(() => undefined));
    ask(request("one", update(NAME)));
    void apply();
    expect(state().job!.status).toBe("running");
    now = new Date("2026-12-27T10:05:00.000Z");
    vi.advanceTimersByTime(10_000);
    expect(state().seenAt).toBe(now.toISOString());
    vi.useRealTimers();
    await apply();
    expect(state().job).toMatchObject({ status: "failed", finishedAt: now.toISOString() });
  });
});

describe("every night", () => {
  it("looks for new versions once, also when npm did not answer at first", async () => {
    await apply();
    await apply();
    expect(search).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({ checkedAt: now.toISOString(), packages: [ENTRY] });
    now = new Date("2026-12-28T03:29:00.000Z");
    await apply();
    expect(search).toHaveBeenCalledTimes(1);
    now = new Date(NIGHT);
    search.mockRejectedValueOnce(new CommandError("no network"));
    await apply();
    expect(state()).toMatchObject({ checkedAt: "2026-12-27T10:00:00.000Z", packages: [ENTRY] });
    await apply();
    await apply();
    expect(search).toHaveBeenCalledTimes(3);
    expect(state().checkedAt).toBe(NIGHT);
    expect(change).not.toHaveBeenCalled();
  });

  describe("with new versions", () => {
    const one = (short: string, version: string, latest: string, more = {}): CatalogEntry => ({
      ...ENTRY,
      ...{ name: `@moduler/${short}`, version, latest, state: "installed" as const },
      ...more,
    });
    const names = ["@moduler/module-a", "@moduler/theme-b"];
    const turn = async (isOn: boolean) => {
      ask({ id: "switch", action: "automatic", isOn });
      await apply();
    };
    beforeEach(() => {
      search.mockResolvedValue([
        one("module-a", "1.0.0", "1.1.0"),
        one("theme-b", "1.0.0", "1.0.1"),
        one("module-major", "1.0.0", "2.0.0"),
        one("module-last", "1.0.0", "1.0.0"),
        one("module-own", "1.0.0", "1.1.0", { state: "own" }),
        ENTRY,
      ]);
    });

    it("installs them, once the owner wants it, but no major one", async () => {
      await apply();
      expect(state().isAutomatic).toBe(false);
      await turn(true);
      await apply();
      // Nothing happens by day.
      expect(change).not.toHaveBeenCalled();
      now = new Date(NIGHT);
      await apply();
      await apply();
      const tasks = names.map((source) => ({ action: "update", source }));
      expect(change).toHaveBeenCalledExactlyOnceWith(
        ...[tasks, { isLenient: true }, expect.any(Function)],
      );
      expect(state().job).toMatchObject({ names, isAutomatic: true, status: "done" });
    });

    it("leaves them when the owner does not want it, or the night is over", async () => {
      await apply();
      now = new Date(NIGHT);
      await apply();
      await turn(true);
      // The server was off that night.
      now = new Date("2026-12-29T09:00:00.000Z");
      await apply();
      expect(search).toHaveBeenCalledTimes(3);
      expect(change).not.toHaveBeenCalled();
      await turn(false);
      now = new Date("2026-12-30T03:30:00.000Z");
      await apply();
      expect(change).not.toHaveBeenCalled();
    });

    it("leaves them when npm did not say it that night", async () => {
      await apply();
      await turn(true);
      now = new Date(NIGHT);
      search.mockRejectedValueOnce(new CommandError("no network"));
      await apply();
      expect(change).not.toHaveBeenCalled();
    });
  });
});
