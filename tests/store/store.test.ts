import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnvFile } from "../../cli/src/store/env-file.ts";
import { CommandError } from "../../cli/src/errors.ts";
import { EnvironmentPrompter } from "../../cli/src/prompts/prompter.ts";
import type { PackageTask, Removal } from "../../cli/src/packages/packages.ts";
import type { Runner, RunOptions } from "../../cli/src/server/runner.ts";
import { completeEnv, forgetVariables, newEnv, saveEnv } from "../../cli/src/store/store-env.ts";
import { Store } from "../../cli/src/store/store.ts";

const EXAMPLE = `MODULER_SIGNING_SECRET=<random>
DATABASE_PASSWORD=<random>
STORE_ADDRESS=store.localhost
ADMIN_ADDRESS=admin.localhost
COMPOSE_PROFILES=
IMAGE_PREFIX=
DATABASE_URL=
RESTIC_REPOSITORY=
MODULER_ENCRYPTION_KEY=<random>
MODULER_LANGUAGE=en
MODULER_STORE_NAME=
MODULER_SUPPORT_EMAIL=
MODULER_COMPANY_NAME=
MODULER_COMPANY_ADDRESS=
MODULER_COMPANY_COUNTRY=
# COMPOSE_PROJECT_NAME=
`;
/** What a new store knows once it is set up. */
const IDENTITY = {
  MODULER_STORE_NAME: "Harbour Lane",
  MODULER_SUPPORT_EMAIL: "help@example.com",
  MODULER_COMPANY_NAME: "Harbour SAS",
  MODULER_COMPANY_ADDRESS: "1 Rue Haute, Lyon",
  MODULER_COMPANY_COUNTRY: "fr",
};
const OPERATOR = {
  MODULER_OPERATOR_EMAIL: "operator@example.com",
  MODULER_OPERATOR_PASSWORD: "a long password",
};
/** Every command of Compose names the file of the variables, which it would not find by itself. */
const COMPOSE = "docker compose --env-file local/.env";
const [OLD, NEW] = ["a", "b"].map((letter) => letter.repeat(40)) as [string, string];
const HEALTHY = JSON.stringify(
  ["core", "worker", "storefront"].map((Service) => ({ Service, Health: "healthy" })),
);

/** @param folder Where. @param path A file. @param text What it holds. */
function write(folder: string, path: string, text: string): void {
  mkdirSync(join(folder, path, ".."), { recursive: true });
  writeFileSync(join(folder, path), text);
}

/** A server that records what it is asked to run. */
class FakeServer implements Runner {
  readonly commands: { line: string; options: RunOptions }[] = [];
  volumes = "";
  state = "0 0";
  head = OLD;
  /** The themes and the modules that are not as in the commit. */
  changes = "";
  /** What the store works with. */
  used = "";
  /** The files of the modules in the nightly backup. */
  nightly: Record<string, string> = {};
  /** The questions of npm. */
  npm: (command: readonly string[]) => string = () => "";
  /** What the storefront says of the pages it opened. */
  pages = JSON.stringify({ opened: 12, failed: 0, skipped: 0 });
  /** The start of the commands that fail once, and what happens then. */
  failing: string[] = [];

  /** Changes the files, as another commit does. */
  onCheckout: () => void = () => undefined;

  /** @inheritdoc */
  run(command: readonly string[], options: RunOptions = {}): Promise<string> {
    const line = command.join(" ");
    this.commands.push({ line, options });
    const failure = this.failing.findIndex((start) => line.startsWith(start));
    if (failure >= 0) {
      this.failing.splice(failure, 1);
      return Promise.reject(new CommandError(`"${line}" failed.`));
    }
    if (line.includes("backup export")) {
      // The name of a backup is its second, and a real one takes longer than that.
      vi.setSystemTime(Date.now() + 1000);
      writeFileSync(options.output!, this.archive(options.input!));
    } else if (options.output) writeFileSync(options.output, "data");
    if (command[0] === "npm") return Promise.resolve(this.npm(command));
    if (line.startsWith("tar -c")) execFileSync("tar", command.slice(1));
    if (line.startsWith("tar -xf")) {
      for (const [path, text] of Object.entries(this.nightly)) write(command.at(-1)!, path, text);
    }
    if (line.endsWith("backup used")) return Promise.resolve(this.used);
    if (line.startsWith("git checkout")) {
      this.head = command.at(-1)!;
      this.onCheckout();
    }
    if (line.startsWith("git status")) return Promise.resolve(this.changes);
    if (line === "git rev-parse HEAD") return Promise.resolve(this.head);
    if (line === "git rev-parse origin/HEAD") return Promise.resolve(NEW);
    if (line.includes(" exec -T ")) return Promise.resolve(this.pages);
    if (line.includes(" ps ")) return Promise.resolve(HEALTHY);
    if (line.endsWith("backup state")) return Promise.resolve(`a notice\n${this.state}`);
    if (line.startsWith("docker volume ls")) return Promise.resolve(this.volumes);
    return Promise.resolve("");
  }

  /** @returns A backup, as the container writes it. */
  archive(first: string): Uint8Array {
    const folder = mkdtempSync(join(tmpdir(), "first-"));
    execFileSync("tar", ["-xf", first, "-C", folder]);
    const files = readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name));
    const entries = files.map((file) => [relative(folder, file), readFileSync(file)] as const);
    rmSync(folder, { recursive: true });
    return zipSync({ ...Object.fromEntries(entries), "database.dump": strToU8("data") });
  }

  /** @returns The commands that hold one of these texts, in order. */
  that(...texts: string[]): string[] {
    return this.commands
      .map(({ line }) => line)
      .filter((line) => texts.some((text) => line.includes(text)));
  }
}

let root: string;
let server: FakeServer;
const env = () => readFileSync(join(root, "local/.env"), "utf8");
const backups = () => readdirSync(join(root, "local/backups"));
const storeWith = (answers: Record<string, string> = {}) =>
  new Store(root, server, new EnvironmentPrompter(answers), () => undefined);
/** Give the store its variables, as `./moduler setup --store` does. */
const setup = (values: Record<string, string> = {}) => {
  const variables = existsSync(join(root, "local/.env")) ? new EnvFile(env()) : newEnv(root);
  for (const [name, value] of Object.entries(values)) variables.set(name, value);
  saveEnv(root, variables);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T10:00:00.000Z") });
  root = mkdtempSync(join(tmpdir(), "store-"));
  writeFileSync(join(root, ".env.example"), EXAMPLE);
  write(root, "local/themes/plain/package.json", "{}");
  server = new FakeServer();
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(root, { recursive: true });
});

describe("the variables of a store", () => {
  it("have random secrets that only the owner reads, and get what they miss", () => {
    setup();
    expect(env()).toMatch(/^MODULER_SIGNING_SECRET=[0-9a-f]{64}$/m);
    expect(statSync(join(root, "local/.env")).mode & 0o777).toBe(0o600);
    const before = env();
    expect(completeEnv(root)).toEqual([]);
    writeFileSync(join(root, ".env.example"), `${EXAMPLE}REDIS_PASSWORD=<random>\n`);
    expect(completeEnv(root)).toEqual(["REDIS_PASSWORD"]);
    expect(env()).toMatch(new RegExp(`^${before.split("\n")[0]}$`, "m"));
    expect(env()).toMatch(/^REDIS_PASSWORD=[0-9a-f]{64}$/m);
  });
});

describe("the private files of a store", () => {
  it("are out of reach of the other users of the server, even in folders that were open", async () => {
    mkdirSync(join(root, "local/state"), { mode: 0o755 });
    mkdirSync(join(root, "local/backups"), { mode: 0o755 });
    setup(IDENTITY);
    await storeWith().backup();
    await storeWith(OPERATOR).deploy();
    const modeOf = (path: string) => statSync(join(root, path)).mode & 0o777;
    expect(["local/state", "local/backups"].map(modeOf)).toEqual([0o700, 0o700]);
    expect(readdirSync(join(root, "local/state")).sort()).toEqual([
      ...["apply", "modules.env", "themes.env", "visitors.env", "work"],
    ]);
    expect(readdirSync(join(root, "local/state/work"))).toEqual([]);
  });
});

describe("the database of a store", () => {
  it.each(["postgres://me@localhost/shop", "postgres://me@127.0.0.1/shop", "db.example.com"])(
    "cannot be %s for the containers",
    async (address) => {
      setup({ DATABASE_URL: address });
      await expect(storeWith().deploy()).rejects.toThrow("DATABASE_URL: ");
      expect(server.commands).toEqual([]);
    },
  );
});

describe("a store without any theme", () => {
  beforeEach(() => rmSync(join(root, "local/themes/plain"), { recursive: true }));

  it("gets the first one before it is built", async () => {
    setup(IDENTITY);
    // The store of this test has no npm to give it.
    await expect(storeWith(OPERATOR).deploy()).rejects.toThrow("npm did not answer");
    expect(server.that("npm view", " build ")).toEqual([
      expect.stringContaining("@moduler/theme-linen@"),
    ]);
  });

  it("is built with a theme that the lock file lacks", async () => {
    const relocks = () => server.that("npm install --package-lock-only");
    const lock = (packages: object) =>
      write(root, "package-lock.json", JSON.stringify({ packages }));
    write(root, "local/themes/plain/package.json", "{}");
    setup();
    server.state = "5 1";
    lock({ "local/themes/plain": {} });
    await storeWith().deploy();
    expect(relocks()).toEqual([]);
    lock({});
    server.npm = () => {
      lock({ "local/themes/plain": {} });
      return "";
    };
    await storeWith().deploy();
    expect(relocks()).toHaveLength(1);
  });

  it("keeps the one it had when an update leaves it to npm", async () => {
    const file = "local/themes/linen/package.json";
    setup();
    write(root, file, JSON.stringify({ name: "@moduler/theme-linen", version: "1.0.0" }));
    server.onCheckout = () => rmSync(join(root, "local/themes/linen"), { recursive: true });
    await storeWith().update(NEW);
    expect(existsSync(join(root, file))).toBe(true);
  });
});

describe("a deployment", () => {
  const builds = () => server.that(" build ").map((line) => line.split(" build ")[1]);

  it("needs the variables of the store", async () => {
    await expect(storeWith().deploy()).rejects.toThrow("run ./moduler setup --store");
  });

  it("asks for the first operator before it builds, and keeps no password", async () => {
    setup(IDENTITY);
    const before = env();
    await expect(storeWith().deploy()).rejects.toThrow("MODULER_OPERATOR_EMAIL");
    const short = storeWith({ ...OPERATOR, MODULER_OPERATOR_PASSWORD: "tooshort" }).deploy();
    await expect(short).rejects.toThrow(/MODULER_OPERATOR_PASSWORD(?!.*tooshort)/);
    expect(builds()).toEqual(["backup", "backup"]);
    expect(server.that(" up ")).toEqual([]);
    expect(env()).toBe(before);

    server.commands.length = 0;
    await storeWith(OPERATOR).deploy();
    expect(env()).toContain(`RELEASE=${OLD}`);
    expect(env()).not.toContain("a long password");
    const steps = server.that(" build ", " up ", "main.ts operator");
    expect(steps.map((line) => / build | up |main\.ts operator/.exec(line)![0].trim())).toEqual([
      ...["build", "build", "up", "main.ts operator"],
    ]);
    const creation = server.commands.find(({ line }) => line.includes("main.ts operator"))!;
    expect(creation.line).not.toContain("a long password");
    expect(creation.options.env).toMatchObject({ OPERATOR_PASSWORD: "a long password" });
  });

  it("names what a new store still needs, and changes nothing", async () => {
    setup({ ...IDENTITY, MODULER_COMPANY_COUNTRY: "" });
    const deployment = storeWith(OPERATOR).deploy();
    await expect(deployment).rejects.toThrow("needs MODULER_COMPANY_COUNTRY: run ./moduler setup");
    expect(server.that(" up ")).toEqual([]);
  });

  it("keeps a database that holds a store, and asks nothing", async () => {
    setup();
    server.state = "12 1";
    await storeWith().deploy();
    expect(server.that("main.ts operator", "import")).toEqual([]);
    expect(server.that(" up ")).toHaveLength(1);
  });

  it("asks for an operator when the store lost its last one", async () => {
    setup();
    server.state = "12 0";
    await storeWith(OPERATOR).deploy();
    expect(server.that("main.ts operator")).toHaveLength(1);
  });

  it("leaves the store that runs with its images when the build fails", async () => {
    setup({ RELEASE: OLD });
    const before = env();
    server.state = "12 1";
    server.head = NEW;
    server.failing = [`${COMPOSE} --profile backup build core`];
    await expect(storeWith().deploy()).rejects.toThrow("build core");
    expect(env()).toBe(before);
  });

  it("stops the tools that are turned off, and only them", async () => {
    server.state = "3 1";
    for (const COMPOSE_PROFILES of ["", "backup", "monitoring,backup"]) {
      setup({ COMPOSE_PROFILES });
      await storeWith().deploy();
    }
    expect(server.that("--profile * rm")).toEqual([
      `${COMPOSE} --profile * rm --stop --force gatus backup`,
      `${COMPOSE} --profile * rm --stop --force gatus`,
    ]);
  });

  it("downloads the images when a registry has them", async () => {
    setup({ IMAGE_PREFIX: "ghcr.io/example/shop" });
    server.state = "1 1";
    await storeWith().deploy();
    expect(server.that(" build ")).toEqual([]);
    expect(server.that(" pull ").map((line) => line.split(" pull ")[1])).toEqual([
      ...["backup", "core storefront backup"],
    ]);
  });

  it("does not let the shell of the operator replace what .env says", async () => {
    setup();
    server.state = "1 1";
    await storeWith().deploy();
    const up = server.commands.find(({ line }) => line.includes(" up "))!;
    expect([...up.options.without!]).toContain("STORE_ADDRESS");
  });
});

describe("an update", () => {
  beforeEach(() => {
    setup({ RELEASE: OLD });
  });

  it("saves the databases, moves to the commit and forgets older images", async () => {
    await storeWith().update(NEW);
    expect(env()).toContain(`RELEASE=${NEW}`);
    expect(server.that("export", "checkout", " build ", " up ", "npm")).toEqual([
      `${COMPOSE} run --rm -T backup export database`,
      `git checkout --quiet --force --detach ${NEW}`,
      `${COMPOSE} --profile backup build core storefront backup`,
      `${COMPOSE} up --detach --remove-orphans`,
    ]);
  });

  it("goes back to the previous version when the new one does not start", async () => {
    server.failing = [`${COMPOSE} up`];
    await expect(storeWith().update()).rejects.toThrow("previous version again");
    const lines = server.commands.map(({ line }) => line);
    const [said, back] = ["logs --tail 20 prepare", "up"].map((task) =>
      lines.findLastIndex((line) => line.startsWith(`${COMPOSE} ${task}`)),
    );
    expect(said).toBeGreaterThan(0);
    expect(said).toBeLessThan(back!);
    expect(server.head).toBe(OLD);
    expect(env()).toContain(`RELEASE=${OLD}`);
    expect(server.that(" up ")).toHaveLength(2);
    expect(server.that("image rm", "npm")).toEqual([]);
  });

  describe("of a server with modules of its own", () => {
    const code = "local/modules/payment-stripe/src/index.ts";
    const read = () => readFileSync(join(root, code), "utf8");
    const put = (version: string, text: string) => {
      const about = { name: "@moduler/module-payment-stripe", version };
      write(root, "local/modules/payment-stripe/package.json", JSON.stringify(about));
      write(root, code, text);
    };
    beforeEach(() => {
      server.changes = "!! local/modules/payment-stripe/";
      put("1.2.0", "installed here");
    });

    it("keeps them, also when the commit has an older version", async () => {
      await storeWith().update(NEW);
      expect(read()).toBe("installed here");
      expect(env()).toMatch(new RegExp(`^RELEASE=${NEW}-[0-9a-f]{12}$`, "m"));
      expect(server.that("package-lock-only")).toHaveLength(1);
      server.onCheckout = () => put("1.1.9", "of the commit");
      await storeWith().update(NEW);
      expect(read()).toBe("installed here");
    });

    it("takes those of the commit when they are newer", async () => {
      server.onCheckout = () => put("1.10.0", "of the commit");
      await storeWith().update(NEW);
      expect(read()).toBe("of the commit");
    });

    it("puts everything back when the new version does not start", async () => {
      server.onCheckout = () => put("1.10.0", "of the commit");
      server.failing = [`${COMPOSE} up`];
      await expect(storeWith().update(NEW)).rejects.toThrow("previous version again");
      expect(read()).toBe("installed here");
    });
  });

  it("refuses a commit that was not merged", async () => {
    server.failing = ["git merge-base"];
    await expect(storeWith().update(NEW)).rejects.toThrow("not in the main branch");
    expect(server.that("checkout", "backup export", " up ")).toEqual([]);
  });

  it("touches nothing when the backup fails", async () => {
    server.failing = [`${COMPOSE} run --rm -T backup export`];
    await expect(storeWith().update(NEW)).rejects.toThrow("export");
    expect(server.that("checkout", " up ")).toEqual([]);
  });

  it.each(["main", "--force", `${NEW}; reboot`, ""])("refuses %j as a commit", async (commit) => {
    await expect(storeWith().update(commit)).rejects.toThrow("full id of a commit");
    expect(server.commands).toEqual([]);
  });

  it("does nothing when the store has this version already", async () => {
    server.head = NEW;
    await storeWith().update();
    expect(server.that("export", " build ", " up ")).toEqual([]);
  });

  it("updates modules with the same build, but none that the new version refuses", async () => {
    const lost = [{ action: "update" as const, source: "@moduler/module-email-lost" }];
    await expect(storeWith().update(NEW, lost)).rejects.toThrow("has no local/modules/email-lost");
    expect(server.head).toBe(OLD);
    expect(server.that(" build ", " up ")).toEqual([]);
  });
});

describe("a change of the modules on the server", () => {
  const NAME = "@moduler/module-email-post";
  const FILE = "local/modules/email-post/package.json";
  const dispose = vi.fn();
  /** Stands for the download of the package. */
  const packages = {
    prepare: vi.fn(async (_tasks: readonly PackageTask[], _isLenient?: boolean) => ({
      folders: ["local/modules/email-post"],
      removed: [] as Removal[],
      apply: async () => {
        write(root, FILE, "{}");
        server.changes = "!! local/modules/email-post/";
      },
      dispose,
    })),
  };
  const install = () => storeWith().change([{ action: "install", source: NAME }], { packages });
  const removal = (...names: string[]) =>
    names.map((source): PackageTask => ({ action: "remove", source, withData: true }));
  beforeEach(() => {
    vi.clearAllMocks();
    setup({ RELEASE: OLD });
  });

  it("is built under a name of its own, after a backup, then replaces the store", async () => {
    await install();
    expect(env()).toMatch(new RegExp(`^RELEASE=${OLD}-[0-9a-f]{12}$`, "m"));
    expect(server.that("export", " build ", " up ", "git checkout")).toEqual([
      `${COMPOSE} run --rm -T backup export database`,
      `${COMPOSE} --profile backup build core storefront backup`,
      `${COMPOSE} up --detach --remove-orphans`,
    ]);
    expect(backups()).toEqual([expect.stringMatching(/-modules\.zip$/)]);
    expect(existsSync(join(root, FILE))).toBe(true);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("goes away when the store does not start with it", async () => {
    server.failing = [`${COMPOSE} up`];
    await expect(install()).rejects.toThrow(/^The change failed: .+ previous version again\.$/);
    expect(existsSync(join(root, FILE))).toBe(false);
    expect(env()).toMatch(new RegExp(`^RELEASE=${OLD}$`, "m"));
    expect(server.that(" up ")).toHaveLength(2);
  });

  it("does not stop the store when it cannot be downloaded or built", async () => {
    server.failing = [`${COMPOSE} --profile backup build`];
    await expect(install()).rejects.toThrow("Nothing changed");
    expect(existsSync(join(root, FILE))).toBe(false);
    server.commands.length = 0;
    packages.prepare.mockRejectedValueOnce(new CommandError("npm did not answer."));
    await expect(install()).rejects.toThrow("npm did not answer");
    expect(server.that("export", " up ")).toEqual([]);
  });

  it("saves and builds nothing when everything is already right", async () => {
    const nothing = { folders: [], removed: [], apply: vi.fn(), dispose };
    packages.prepare.mockResolvedValueOnce(nothing);
    const tasks: PackageTask[] = [{ action: "update", source: NAME }];
    await storeWith().change(tasks, { packages, isLenient: true });
    expect(packages.prepare).toHaveBeenCalledWith(tasks, true);
    expect(server.commands).toEqual([]);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("deletes the data once the new version is in service, with the version before", async () => {
    write(root, FILE, JSON.stringify({ name: NAME, version: "1.0.0" }));
    const example = "EMAIL_POST_KEY=<random>\nEMAIL_POST_PLACE=eu\nMODULER_SIGNING_SECRET=mine\n";
    write(root, "local/modules/email-post/.env.example", example);
    const secret = /^MODULER_SIGNING_SECRET=(.*)$/m.exec(env())![1];
    // A deployment gives the module its variables, and nothing else.
    server.state = "1 1";
    setup({ EMAIL_POST_PLACE: "us" });
    await storeWith().deploy();
    const key = /^EMAIL_POST_KEY=([0-9a-f]{64})$/m.exec(env())![1]!;
    const given = () => readFileSync(join(root, "local/state/modules.env"), "utf8").trim();
    expect(given()).toBe(`EMAIL_POST_KEY=${key}\nEMAIL_POST_PLACE=us`);
    expect(env()).toContain(`MODULER_SIGNING_SECRET=${secret}`);
    const release = /^RELEASE=(.*)$/m.exec(env())![1]!;

    const folders = ["local/modules/email-post"];
    const remover = {
      prepare: async () => ({
        ...{ folders, removed: [{ folder: folders[0]!, keepsData: false }] },
        apply: async () => rmSync(join(root, "local/modules/email-post"), { recursive: true }),
        dispose,
      }),
    };
    server.commands.length = 0;
    await storeWith().change(removal(NAME), { packages: remover });
    const steps = server.that(" up ", "main.ts command", "image ls");
    expect(steps[1]).toBe(
      `${COMPOSE} run --rm -T -e EMAIL_POST_KEY -e EMAIL_POST_PLACE -e RELEASE -e STORE_COMMAND -e LOG_LEVEL prepare node src/main.ts command`,
    );
    expect([steps[0], steps[2]]).toEqual([
      expect.stringContaining(" up "),
      expect.stringContaining("image ls"),
    ]);
    const { options } = server.commands.find(({ line }) => line.includes("main.ts command"))!;
    expect(options.env).toEqual({
      ...{ EMAIL_POST_KEY: key, EMAIL_POST_PLACE: "us", RELEASE: release, LOG_LEVEL: "error" },
      COMPOSE_PROGRESS: "quiet",
      STORE_COMMAND: JSON.stringify({ action: "remove-packages", folders, keepsData: false }),
    });
    expect(env()).not.toContain("EMAIL_POST");
    expect(given()).toBe("");
  });

  it("keeps the variables with the data of a module, for the day it comes back", async () => {
    write(root, FILE, JSON.stringify({ name: NAME, version: "1.0.0" }));
    write(root, "local/modules/email-post/.env.example", "EMAIL_POST_PLACE=eu\n");
    setup({ EMAIL_POST_PLACE: "us" });
    const change = await packages.prepare([]);
    const [folder] = change.folders;
    packages.prepare.mockResolvedValueOnce({
      ...change,
      removed: [{ folder: folder!, keepsData: true }],
    });
    await storeWith().change([{ action: "remove", source: NAME }], { packages });
    const { options } = server.commands.find(({ line }) => line.includes("main.ts command"))!;
    expect(JSON.parse(options.env!.STORE_COMMAND!)).toMatchObject({ keepsData: true });
    expect(env()).toContain("EMAIL_POST_PLACE=us");
  });

  it("keeps the variables of a module whose data could not be deleted", async () => {
    write(root, FILE, JSON.stringify({ name: NAME, version: "1.0.0" }));
    write(root, "local/modules/email-post/.env.example", "EMAIL_POST_PLACE=eu\n");
    setup({ EMAIL_POST_PLACE: "us" });
    server.failing = [`${COMPOSE} run --rm -T -e EMAIL_POST_PLACE -e RELEASE`];
    const change = await packages.prepare([]);
    packages.prepare.mockResolvedValueOnce({
      ...change,
      removed: [{ folder: change.folders[0]!, keepsData: false }],
    });
    await storeWith().change(removal(NAME), { packages });
    expect(server.that("main.ts command")).toHaveLength(1);
    expect(env()).toContain("EMAIL_POST_PLACE=us");
  });

  it("never takes away what the store works with", async () => {
    server.used = "local/modules/email-post\nlocal/themes/linen";
    const remove = (...names: string[]) => storeWith().change(removal(...names), { packages });
    await expect(remove("module-payment-stripe", NAME)).rejects.toThrow(
      "./moduler deactivate --module email-post",
    );
    await expect(remove("theme-linen")).rejects.toThrow("choose another theme");
    expect(packages.prepare).not.toHaveBeenCalled();
    await remove("module-payment-stripe");
    expect(packages.prepare).toHaveBeenCalledTimes(1);
  });

  it("is refused when the images are built elsewhere", async () => {
    setup({ IMAGE_PREFIX: "ghcr.io/a/b" });
    await expect(install()).rejects.toThrow("built elsewhere");
    expect(server.commands).toEqual([]);
  });

  it("needs a store on this server", async () => {
    expect(await storeWith().isDeployed()).toBe(false);
    server.volumes = "store_postgres";
    expect(await storeWith().isDeployed()).toBe(true);
    rmSync(join(root, "local/.env"));
    expect(await storeWith().isDeployed()).toBe(false);
  });
});

describe("the pages", () => {
  const messages: string[] = [];
  const store = (answers: Record<string, string> = {}) =>
    new Store(root, server, new EnvironmentPrompter(answers), (line) => messages.push(line));
  const steps = () =>
    server
      .that(" up ", "main.ts operator", " exec -T ")
      .map((line) => / up |main\.ts operator| exec -T /.exec(line)![0].trim());
  beforeEach(() => {
    messages.length = 0;
    setup();
    server.state = "12 1";
  });

  it("are prepared once the store answers, without showing the secret", async () => {
    await store().deploy();
    expect(steps()).toEqual(["up", "exec -T"]);
    const [line] = server.that(" exec -T ");
    expect(line).toContain(`${COMPOSE} exec -T storefront node -e`);
    expect(line).not.toContain(/^MODULER_SIGNING_SECRET=(.*)$/m.exec(env())![1]);
    expect(messages).toContain("Pages ready: 12");
  });

  it("are prepared after the operator of a new store, an update, and a return", async () => {
    server.state = "0 0";
    setup(IDENTITY);
    await store(OPERATOR).deploy();
    expect(steps()).toEqual(["up", "main.ts operator", "exec -T"]);
    server.commands.length = 0;
    await store().update(NEW);
    expect(steps()).toEqual(["up", "exec -T"]);
    server.commands.length = 0;
    server.head = OLD;
    server.failing = [`${COMPOSE} up`];
    await expect(store().update(NEW)).rejects.toThrow("previous version again");
    expect(steps()).toEqual(["up", "up", "exec -T"]);
  });

  it.each([
    ["does not answer", { failing: [`${COMPOSE} exec`] }],
    ["answers something else", { pages: "" }],
  ])("never stop a deployment, when the storefront %s", async (_name, state) => {
    Object.assign(server, state);
    await store().update(NEW);
    expect(env()).toContain(`RELEASE=${NEW}`);
    expect(messages.join()).toContain("The pages were not prepared");
  });

  it("say how many are missing", async () => {
    server.pages = JSON.stringify({ opened: 9, failed: 1, skipped: 2 });
    await store().deploy();
    expect(messages).toContain("Pages ready: 9, failed: 1, left for later: 2");
  });
});

describe("a restoration", () => {
  const FILE = "local/modules/email-post/package.json";
  const ABOUT = JSON.stringify({ name: "@moduler/module-email-post", version: "1.0.0" });
  const DATABASE = `${COMPOSE} run --rm -T backup import`;

  it("asks for the address of a store that has data, and saves it first", async () => {
    setup();
    await storeWith().backup();
    const [name] = backups() as [string];
    server.state = "3 1";
    await expect(storeWith().restore()).rejects.toThrow("MODULER_REPLACE_STORE");
    const wrong = storeWith({ MODULER_REPLACE_STORE: "other.example.com" }).restore();
    await expect(wrong).rejects.toThrow(/The address is "store\.localhost"\. The data .* change/);
    expect(server.that(" import", " rm --stop")).toEqual([]);
    await storeWith({ MODULER_REPLACE_STORE: "store.localhost" }).restore();
    expect(server.commands.find(({ line }) => line === DATABASE)!.options.input).toBe(
      join(root, "local/backups", name),
    );
    expect(backups().some((other) => other.endsWith("-restore.zip"))).toBe(true);
  });

  it("stops the store, replaces its data, and forgets what Redis keeps of it", async () => {
    setup();
    await storeWith().backup();
    server.volumes = "store_postgres\nstore_redis\nstore_uploads\nstore_caddy";
    server.commands.length = 0;
    await storeWith().restore();
    expect(server.that(" import", " rm --stop", "volume rm", " tar ", " up ")).toEqual([
      `${COMPOSE} rm --stop --force core worker storefront`,
      DATABASE,
      `${COMPOSE} run --rm -T --no-deps --entrypoint tar prepare x -C /app/apps/core/static`,
      `${COMPOSE} rm --stop --force redis`,
      "docker volume rm store_redis",
      `${COMPOSE} up --detach --remove-orphans`,
      `${COMPOSE} --profile * rm --stop --force gatus backup`,
    ]);
    expect(server.that("main.ts operator")).toEqual([]);
  });

  it("starts the store as it was when the data cannot be read", async () => {
    setup({ RELEASE: OLD });
    await storeWith().backup();
    setup({ MODULER_ENCRYPTION_KEY: "of-now" });
    const before = env();
    server.failing = [DATABASE];
    await expect(storeWith().restore()).rejects.toThrow("The data of the store did not change.");
    expect(env()).toBe(before);
    expect(server.that(" up ")).toHaveLength(1);
  });

  it("takes the keys that read the data, and leaves the other variables", async () => {
    setup({ MODULER_ENCRYPTION_KEY: "of-the-backup", ADMIN_ADDRESS: "old.example.com" });
    await storeWith().backup();
    setup({ MODULER_ENCRYPTION_KEY: "of-now", ADMIN_ADDRESS: "new.example.com" });
    await storeWith().restore();
    expect(env()).toContain("MODULER_ENCRYPTION_KEY=of-the-backup");
    expect(env()).toContain("ADMIN_ADDRESS=new.example.com");
  });

  it("moves a store to a new server, with its variables and its modules", async () => {
    write(root, FILE, ABOUT);
    write(root, "local/modules/email-post/.env.example", "EMAIL_POST_KEY=<random>\n");
    setup({ STORE_ADDRESS: "shop.example.com" });
    const before = env();
    await storeWith().backup();
    const path = join(root, "moved.zip");
    renameSync(join(root, "local/backups", backups()[0]!), path);
    rmSync(join(root, "local"), { recursive: true });
    server.commands.length = 0;
    await storeWith().restore(path);
    expect(env()).toContain("STORE_ADDRESS=shop.example.com");
    for (const name of ["MODULER_SIGNING_SECRET", "EMAIL_POST_KEY"]) {
      const line = new RegExp(`^${name}=\\w{64}$`, "m");
      expect(line.exec(env())![0]).toBe(line.exec(before)![0]);
    }
    expect(readFileSync(join(root, FILE), "utf8")).toBe(ABOUT);
    expect(existsSync(join(root, "local/themes/plain/package.json"))).toBe(true);
    // Its images have the modules before the data comes.
    const steps = server.that("package-lock-only", " build ", " import", " up ");
    expect(steps.map((line) => /lock-only| build \w+| import| up /.exec(line)![0])).toEqual([
      ...[" build backup", "lock-only", " build core", " import", " up "],
    ]);
  });

  it("gives back the variables of a module that was removed with its data", async () => {
    write(root, FILE, '{ "name": "module-email-post" }');
    write(root, "local/modules/email-post/.env.example", "EMAIL_POST_KEY=<random>\n");
    setup();
    const [key] = /EMAIL_POST_KEY=\w{64}/.exec(env())!;
    await storeWith().backup();
    rmSync(join(root, "local/modules/email-post"), { recursive: true });
    forgetVariables(root, ["EMAIL_POST_KEY"]);
    await storeWith().restore();
    expect(env()).toContain(key);
  });

  describe("of the last backup off this server", () => {
    beforeEach(() => {
      server.nightly = { [FILE]: ABOUT };
    });

    it("needs a place for it", async () => {
      setup();
      await expect(storeWith().restoreOutside()).rejects.toThrow("has no place for its backups");
      await expect(storeWith().backupOutside()).rejects.toThrow("has no place for its backups");
      expect(server.commands).toEqual([]);
      setup({ RESTIC_REPOSITORY: "s3:bucket" });
      await storeWith().backupOutside();
      expect(server.that("backup")).toEqual([`${COMPOSE} run --rm -T backup now`]);
    });

    it("brings the modules that the store lacks, and keeps the others", async () => {
      setup({ RESTIC_REPOSITORY: "s3:bucket" });
      await storeWith().restoreOutside();
      expect(readFileSync(join(root, FILE), "utf8")).toBe(ABOUT);
      expect(server.that(" import")).toEqual([`${DATABASE} latest`]);
      write(root, FILE, "{}");
      await storeWith().restoreOutside();
      expect(readFileSync(join(root, FILE), "utf8")).toBe("{}");
    });

    it("gives up before the data when npm refuses the modules", async () => {
      setup({ RESTIC_REPOSITORY: "s3:bucket" });
      server.failing = ["npm install"];
      await expect(storeWith().restoreOutside()).rejects.toThrow("npm install");
      expect(existsSync(join(root, FILE))).toBe(false);
      expect(server.that(" import", " rm --stop")).toEqual([]);
    });
  });

  it("refuses a backup that is not there", async () => {
    setup();
    await expect(storeWith().restore("missing.zip")).rejects.toThrow(
      "There is no file missing.zip",
    );
    await expect(storeWith().restore()).rejects.toThrow("There is no backup in local/backups");
  });
});
