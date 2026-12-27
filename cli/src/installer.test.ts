import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandError } from "./env-file.ts";
import { Installer, installerFolders, type InstallerState } from "./installer.ts";
import type { CatalogEntry } from "./packages.ts";
import { packed } from "./testing.ts";

const NAME = "@modulerjs/module-email-post";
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
type Dependencies = ConstructorParameters<typeof Installer>[1];
const search = vi.fn<Dependencies["search"]>();
const catalog = vi.fn<Dependencies["catalog"]>();
const change = vi.fn<Dependencies["change"]>();
const installer = () =>
  new Installer(root, { search, catalog, change, nightAt: () => "03:30", now: () => now });
const state = () =>
  JSON.parse(
    readFileSync(join(root, ".store/installer/state/state.json"), "utf8"),
  ) as InstallerState;
const requests = () => join(root, ".store/installer/requests");
const ask = (body: unknown, file = "1.json") =>
  writeFileSync(join(requests(), file), typeof body === "string" ? body : JSON.stringify(body));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "store-"));
  installerFolders(root);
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

describe("the installer", () => {
  it("changes what the admin asks for, once, and says how it went", async () => {
    change.mockImplementation(async (_job, log) => {
      log("Building");
      expect(state().job).toMatchObject({ status: "running", lines: ["Building"] });
    });
    const installed: CatalogEntry = { ...ENTRY, version: "1.0.0", state: "installed" };
    catalog.mockReturnValue([installed]);
    ask({ id: "one", action: "install", names: [NAME] });
    const service = installer();
    await service.work();
    const job = { id: "one", action: "install", names: [NAME], isAutomatic: false };
    expect(change).toHaveBeenCalledWith(expect.objectContaining(job), expect.any(Function));
    expect(state()).toMatchObject({
      seenAt: now.toISOString(),
      job: { ...job, status: "done", lines: ["Building"] },
      packages: [installed],
    });
    // The folders say what changed: npm is not asked for that.
    expect(search).not.toHaveBeenCalled();
    await service.work();
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("tells the operator why it failed, and nothing about a defect", async () => {
    const service = installer();
    change.mockRejectedValueOnce(new CommandError("npm did not answer."));
    ask({ id: "one", action: "update", names: [NAME] });
    await service.work();
    expect(state().job).toMatchObject({ status: "failed", lines: ["npm did not answer."] });
    change.mockRejectedValueOnce(new Error("/home/somebody/secret"));
    ask({ id: "two", action: "remove", names: [NAME] });
    await service.work();
    expect(state().job).toMatchObject({
      status: "failed",
      lines: ["Something unexpected happened."],
    });
  });

  it.each<[string, unknown]>([
    ["another scope", { id: "a", action: "install", names: [NAME, "@someone/module-email-post"] }],
    ["an option of npm", { id: "a", action: "install", names: ["--registry=http://x"] }],
    ["a path", { id: "a", action: "install", names: ["@modulerjs/module-../../x"] }],
    ["another action", { id: "a", action: "deploy", names: [NAME] }],
    ["another id", { id: "../a", action: "install", names: [NAME] }],
    ["no name", { id: "a", action: "remove", names: [] }],
    ["one name instead of a list", { id: "a", action: "remove", names: NAME }],
    ["a switch without its side", { id: "a", action: "automatic", isOn: "yes" }],
    ["something else", "null"],
    ["half a request", "{"],
    ["a long file", " ".repeat(9000)],
  ])("ignores and deletes %s", async (_name, body) => {
    ask(body);
    await installer().work();
    expect(change).not.toHaveBeenCalled();
    expect(readdirSync(requests())).toEqual([]);
  });

  it("removes what came from an archive, with its data only when the owner wants it", async () => {
    const names = ["@someone/module-email-own", "theme-own"];
    ask({ id: "one", action: "remove", names, withData: true }, "1.json");
    ask({ id: "two", action: "remove", names, withData: "yes" }, "2.json");
    // An update never deletes anything.
    ask({ id: "three", action: "update", names: [NAME], withData: true }, "3.json");
    const service = installer();
    for (let count = 0; count < 3; count++) await service.work();
    expect(change.mock.calls.map(([job]) => [job.names, job.withData])).toEqual([
      ...[
        [names, true],
        [names, false],
        [[NAME], false],
      ],
    ]);
  });

  it("installs an archive once, and says what it holds", async () => {
    const { content } = packed({ name: "@someone/module-email-own" });
    writeFileSync(join(requests(), "one.zip"), content);
    ask({ id: "one", action: "archive" });
    const service = installer();
    await service.work();
    const [job] = change.mock.calls[0]!;
    expect(job).toMatchObject({ action: "install", names: ["@someone/module-email-own"] });
    expect(Buffer.from(job.archive!)).toEqual(Buffer.from(content));
    expect(readdirSync(requests())).toEqual([]);
    expect(state().job).toMatchObject({ status: "done" });
    expect(state().job).not.toHaveProperty("archive");
  });

  it("does not read an archive that is a link", async () => {
    const target = join(root, "secret");
    writeFileSync(target, "secret");
    symlinkSync(target, join(requests(), "one.zip"));
    ask({ id: "one", action: "archive" });
    await installer().work();
    expect(change.mock.calls[0]![0].archive).toHaveLength(0);
    expect(readFileSync(target, "utf8")).toBe("secret");
  });

  it("does not follow a link, and leaves a request that is being written", async () => {
    const target = join(root, "target.json");
    writeFileSync(target, JSON.stringify({ id: "a", action: "install", names: [NAME] }));
    symlinkSync(target, join(requests(), "1.json"));
    ask("{", "2");
    await installer().work();
    expect(change).not.toHaveBeenCalled();
    expect(existsSync(target)).toBe(true);
    expect(readdirSync(requests())).toEqual(["2"]);
  });

  it("asks npm when it starts, then every night, and when the admin wants", async () => {
    const service = installer();
    await service.work();
    await service.work();
    expect(search).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({ checkedAt: now.toISOString(), packages: [ENTRY] });
    now = new Date("2026-12-28T03:29:00.000Z");
    await service.work();
    expect(search).toHaveBeenCalledTimes(1);
    now = new Date(NIGHT);
    search.mockRejectedValueOnce(new CommandError("no network"));
    await service.work();
    await service.work();
    expect(search).toHaveBeenCalledTimes(2);
    expect(state()).toMatchObject({ checkedAt: "2026-12-27T10:00:00.000Z", packages: [ENTRY] });
    ask({ id: "now", action: "check" });
    await service.work();
    expect(search).toHaveBeenCalledTimes(3);
    expect(state().checkedAt).toBe(NIGHT);
    expect(change).not.toHaveBeenCalled();
  });

  describe("with new versions", () => {
    const one = (short: string, version: string, latest: string, more = {}): CatalogEntry => ({
      ...ENTRY,
      ...{ name: `@modulerjs/${short}`, version, latest, state: "installed" as const },
      ...more,
    });
    const names = ["@modulerjs/module-a", "@modulerjs/theme-b"];
    const turn = async (service: Installer, isOn: boolean) => {
      ask({ id: "switch", action: "automatic", isOn });
      await service.work();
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

    it("installs them at night, once the owner wants it, but no major one", async () => {
      const service = installer();
      await service.work();
      expect(state().isAutomatic).toBe(false);
      await turn(service, true);
      // The choice stays when the service starts again, and nothing happens by day.
      const next = installer();
      await next.work();
      expect(state().isAutomatic).toBe(true);
      expect(change).not.toHaveBeenCalled();
      now = new Date(NIGHT);
      await next.work();
      await next.work();
      expect(change).toHaveBeenCalledTimes(1);
      const job = { action: "update", names, isAutomatic: true };
      expect(change).toHaveBeenCalledWith(expect.objectContaining(job), expect.any(Function));
      expect(state().job).toMatchObject({ ...job, status: "done" });
    });

    it("leaves them when the owner does not want it, or the night is over", async () => {
      const service = installer();
      await service.work();
      now = new Date(NIGHT);
      await service.work();
      await turn(service, true);
      // The server was off that night.
      now = new Date("2026-12-29T09:00:00.000Z");
      await service.work();
      expect(search).toHaveBeenCalledTimes(3);
      expect(change).not.toHaveBeenCalled();
      await turn(service, false);
      now = new Date("2026-12-30T03:30:00.000Z");
      await service.work();
      expect(change).not.toHaveBeenCalled();
    });
  });

  it("says that a job did not end when the service was stopped", async () => {
    change.mockReturnValue(new Promise(() => undefined));
    ask({ id: "one", action: "install", names: [NAME] });
    void installer().work();
    expect(state().job!.status).toBe("running");
    installer();
    expect(state().job).toMatchObject({ status: "failed", finishedAt: now.toISOString() });
  });
});
