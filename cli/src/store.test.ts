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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandError } from "./env-file.ts";
import { EnvironmentPrompter } from "./prompter.ts";
import type { Runner, RunOptions } from "./runner.ts";
import { forgetVariables, setup } from "./setup.ts";
import { Store } from "./store.ts";

const EXAMPLE = `JWT_SECRET=<random>
MEDUSA_DB_PASSWORD=<random>
STORE_ADDRESS=store.localhost
ADMIN_ADDRESS=admin.localhost
COMPOSE_PROFILES=
IMAGE_PREFIX=
DATABASE_URL=
RESTIC_REPOSITORY=
# COMPOSE_PROJECT_NAME=
`;
const ANSWERS = {
  MODULER_LANGUAGE: "fr",
  MODULER_STORE_NAME: "Harbour Lane",
  MODULER_SUPPORT_EMAIL: "help@example.com",
  MODULER_COMPANY_NAME: "Harbour SAS",
  MODULER_COMPANY_ADDRESS: "1 Rue Haute, Lyon",
  MODULER_COMPANY_COUNTRY: "fr",
  STORE_ADDRESS: "shop.example.com",
  MODULER_OPERATOR_EMAIL: "operator@example.com",
  MODULER_OPERATOR_PASSWORD: "a long password",
};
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
    if (options.output) writeFileSync(options.output, "data");
    if (command[0] === "npm") return Promise.resolve(this.npm(command));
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

  /** @returns The commands that hold one of these texts, in order. */
  that(...texts: string[]): string[] {
    return this.commands
      .map(({ line }) => line)
      .filter((line) => texts.some((text) => line.includes(text)));
  }
}

let root: string;
let server: FakeServer;
const env = () => readFileSync(join(root, ".env"), "utf8");
const backups = () => readdirSync(join(root, ".store/backups"));
const storeWith = (variables: Record<string, string> = {}) =>
  new Store(root, server, new EnvironmentPrompter(variables), variables, () => undefined);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "store-"));
  writeFileSync(join(root, ".env.example"), EXAMPLE);
  write(root, "local/themes/plain/package.json", "{}");
  server = new FakeServer();
});
afterEach(() => rmSync(root, { recursive: true }));

describe("setup", () => {
  it("writes random secrets that only the owner reads, then adds what is missing", () => {
    expect(setup(root).isNew).toBe(true);
    expect(env()).toMatch(/^JWT_SECRET=[0-9a-f]{64}$/m);
    expect(statSync(join(root, ".env")).mode & 0o777).toBe(0o600);
    const before = env();
    expect(setup(root)).toEqual({ isNew: false, added: [] });
    writeFileSync(join(root, ".env.example"), `${EXAMPLE}REDIS_PASSWORD=<random>\n`);
    expect(setup(root).added).toEqual(["REDIS_PASSWORD"]);
    expect(env()).toMatch(new RegExp(`^${before.split("\n")[0]}$`, "m"));
    expect(env()).toMatch(/^REDIS_PASSWORD=[0-9a-f]{64}$/m);
  });
});

describe("the database of a store", () => {
  it.each(["postgres://me@localhost/shop", "postgres://me@127.0.0.1/shop", "db.example.com"])(
    "cannot be %s for the containers",
    async (address) => {
      setup(root);
      writeFileSync(join(root, ".env"), env().replace("DATABASE_URL=", `DATABASE_URL=${address}`));
      await expect(storeWith().deploy()).rejects.toThrow("DATABASE_URL: ");
      expect(server.commands).toEqual([]);
    },
  );
});

describe("a store without any theme", () => {
  beforeEach(() => rmSync(join(root, "local/themes/plain"), { recursive: true }));

  it("gets the first one before it is built", async () => {
    setup(root);
    // The store of this test has no npm to give it.
    await expect(storeWith(ANSWERS).deploy()).rejects.toThrow("npm did not answer");
    rmSync(join(root, ".env"));
    await expect(storeWith(ANSWERS).create()).rejects.toThrow("npm did not answer");
    expect(server.that("npm view", " build ")).toEqual([
      expect.stringContaining("@moduler/theme-linen@"),
      expect.stringContaining("@moduler/theme-linen@"),
    ]);
  });

  it("is built with a theme that the lock file lacks", async () => {
    const relocks = () => server.that("npm install --package-lock-only");
    const lock = (packages: object) =>
      write(root, "package-lock.json", JSON.stringify({ packages }));
    write(root, "local/themes/plain/package.json", "{}");
    setup(root);
    server.state = "5 1";
    lock({ "local/themes/plain": {} });
    await storeWith().deploy();
    expect(relocks()).toEqual([]);
    lock({});
    await storeWith().deploy();
    expect(relocks()).toHaveLength(1);
  });

  it("keeps the one it had when an update leaves it to npm", async () => {
    const file = "local/themes/linen/package.json";
    setup(root);
    write(root, file, JSON.stringify({ name: "@moduler/theme-linen", version: "1.0.0" }));
    server.onCheckout = () => rmSync(join(root, "local/themes/linen"), { recursive: true });
    await storeWith().update(NEW);
    expect(existsSync(join(root, file))).toBe(true);
  });
});

describe("a new store", () => {
  it("writes the answers, starts, then creates the operator without keeping the password", async () => {
    await storeWith(ANSWERS).create();
    expect(env()).not.toContain("Harbour");
    const { options } = server.commands.find(({ line }) => line.includes(" up "))!;
    expect(JSON.parse(options.env!.SETUP_ANSWERS!)).toEqual({
      settings: {
        "identity.name": "Harbour Lane",
        "identity.supportEmail": "help@example.com",
        "identity.legalEntity.name": "Harbour SAS",
        "identity.legalEntity.address": "1 Rue Haute, Lyon",
        "identity.legalEntity.country": "fr",
      },
      setup: { defaultLocale: "fr" },
    });
    expect(env()).toContain("ADMIN_ADDRESS=admin.shop.example.com");
    expect(env()).toContain(`RELEASE=${OLD}`);
    expect(env()).not.toContain("a long password");
    const steps = server.that(" build ", " up ", "operator.js");
    expect(steps.map((line) => / build | up |operator\.js/.exec(line)![0].trim())).toEqual([
      "build",
      "up",
      "operator.js",
    ]);
    const creation = server.commands.find(({ line }) => line.includes("operator.js"))!;
    expect(creation.line).not.toContain("a long password");
    expect(creation.options.env).toMatchObject({ OPERATOR_PASSWORD: "a long password" });
  });

  it("names the answer that is missing or wrong, and changes nothing", async () => {
    await expect(storeWith({ ...ANSWERS, STORE_ADDRESS: "https://x" }).create()).rejects.toThrow(
      "Set STORE_ADDRESS",
    );
    const short = storeWith({ ...ANSWERS, MODULER_OPERATOR_PASSWORD: "tooshort" }).create();
    await expect(short).rejects.toThrow(/MODULER_OPERATOR_PASSWORD(?!.*tooshort)/);
    expect(readdirSync(root).sort()).toEqual([".env.example", "local"]);
    expect(server.that(" up ", " down ")).toEqual([]);
  });

  it("installs the modules that the operator chose before it is built", async () => {
    write(root, "local/modules/email-smtp/package.json", "{}");
    const answers = { ...ANSWERS, MODULER_MODULES: "module-email-smtp,module-email-post" };
    // The first one is there already, and the store has no npm to ask for the other.
    await expect(storeWith(answers).create()).rejects.toThrow("npm did not answer");
    expect(server.that("npm", " build ")).toEqual([
      expect.stringContaining("npm view @moduler/module-email-post@"),
    ]);
    await storeWith({ ...answers, IMAGE_PREFIX: "ghcr.io/a/b" }).create();
    expect(server.that("npm")).toHaveLength(1);
  });

  describe("on a server that has one", () => {
    beforeEach(() => {
      setup(root);
      writeFileSync(
        join(root, ".env"),
        env().replace("STORE_ADDRESS=store.localhost", "STORE_ADDRESS=old.example.com"),
      );
      server.volumes = "store_postgres\nstore_uploads\nstore_caddy\nstore_backup";
    });

    it("keeps everything until the address of the old store is given", async () => {
      const before = env();
      await expect(storeWith(ANSWERS).create()).rejects.toThrow("MODULER_REPLACE_STORE");
      await expect(
        storeWith({ ...ANSWERS, MODULER_REPLACE_STORE: "Other" }).create(),
      ).rejects.toThrow('The address is "old.example.com"');
      expect(server.that(" down ", "volume rm")).toEqual([]);
      expect(env()).toBe(before);
    });

    it("saves its settings and data first, then deletes its data but not its certificates", async () => {
      const before = env();
      await storeWith({ ...ANSWERS, MODULER_REPLACE_STORE: "old.example.com" }).create();
      const [name] = backups();
      expect(readFileSync(join(root, ".store/backups", name!, "env"), "utf8")).toBe(before);
      expect(server.that("export", "volume rm", " up ")).toEqual([
        "docker compose run --rm -T backup export all",
        "docker volume rm store_postgres store_uploads",
        "docker compose up --detach --remove-orphans",
      ]);
      const secret = /^JWT_SECRET=.*$/m;
      expect(secret.exec(env())![0]).not.toBe(secret.exec(before)![0]);
    });

    it("does not touch a store whose outside database would be used again", async () => {
      const DATABASE_URL = "postgres://db.example.com/store";
      const line = `DATABASE_URL=${DATABASE_URL}`;
      writeFileSync(join(root, ".env"), env().replace("DATABASE_URL=", line));
      const answers = {
        ...ANSWERS,
        DATABASE_URL,
        MODULER_REPLACE_STORE: "old.example.com",
      };
      await expect(storeWith(answers).create()).rejects.toThrow("give an empty one");
      expect(server.that("export", " down ", "volume rm")).toEqual([]);
    });

    it("stops when the backup fails", async () => {
      server.failing = ["docker compose run --rm -T backup export"];
      const creation = storeWith({ ...ANSWERS, MODULER_REPLACE_STORE: "old.example.com" }).create();
      await expect(creation).rejects.toThrow("export");
      expect(server.that(" down ", "volume rm")).toEqual([]);
    });
  });

  it("refuses an outside database that holds a store", async () => {
    server.state = "12 1";
    await expect(storeWith(ANSWERS).create()).rejects.toThrow("give an empty one");
    expect(server.that(" up ")).toEqual([]);
  });

  it("refuses to guess the secrets of data whose .env is lost", async () => {
    server.volumes = "store_postgres";
    await expect(storeWith(ANSWERS).create()).rejects.toThrow(".env is missing");
  });
});

describe("a deployment", () => {
  it("needs a .env", async () => {
    await expect(storeWith().deploy()).rejects.toThrow("Create a new store");
  });

  it("keeps a database that holds a store, and asks nothing", async () => {
    setup(root);
    server.state = "12 1";
    await storeWith({ STORE_ADDRESS: "shop.example.com" }).deploy();
    expect(env()).toContain("STORE_ADDRESS=shop.example.com");
    expect(server.that("operator.js", "import")).toEqual([]);
    expect(server.commands.some(({ options }) => options.env?.SETUP_ANSWERS)).toBe(false);
  });

  it("fills an empty database with the first settings and the operator", async () => {
    setup(root);
    await expect(storeWith().deploy()).rejects.toThrow("MODULER_STORE_NAME");
    expect(server.that(" up ")).toEqual([]);
    await storeWith(ANSWERS).deploy();
    const { options } = server.commands.find(({ line }) => line.includes(" up "))!;
    expect(options.env!.SETUP_ANSWERS).toContain("Harbour Lane");
    expect(server.that("operator.js")).toHaveLength(1);
  });

  it("restores the nightly backup into an empty database, with the apps stopped", async () => {
    setup(root);
    await storeWith({ RESTIC_REPOSITORY: "s3:bucket", MODULER_RESTORE: "latest" }).deploy();
    expect(server.that("compose rm --stop", "import", " tar", " up ")).toEqual([
      "docker compose rm --stop --force core worker storefront",
      "docker compose run --rm -T backup import latest",
      "docker compose run --rm -T --no-deps --entrypoint tar migrate x -C /app/apps/core/.medusa/server/static",
      "docker compose up --detach --remove-orphans",
    ]);
    expect(server.that("operator.js")).toEqual([]);
  });

  it("stops the tools that are turned off, and only them", async () => {
    setup(root);
    server.state = "3 1";
    await storeWith({ COMPOSE_PROFILES: "" }).deploy();
    await storeWith({ COMPOSE_PROFILES: "backup" }).deploy();
    await storeWith({ COMPOSE_PROFILES: "monitoring,backup" }).deploy();
    expect(server.that("--profile * rm")).toEqual([
      "docker compose --profile * rm --stop --force gatus backup",
      "docker compose --profile * rm --stop --force gatus",
    ]);
  });

  it("downloads the images when a registry has them", async () => {
    setup(root);
    server.state = "1 1";
    await storeWith({ IMAGE_PREFIX: "ghcr.io/example/shop" }).deploy();
    expect(server.that(" build ")).toEqual([]);
    expect(server.that(" pull ")).toHaveLength(1);
  });

  it("does not let the shell of the operator replace what .env says", async () => {
    setup(root);
    server.state = "1 1";
    await storeWith().deploy();
    const up = server.commands.find(({ line }) => line.includes(" up "))!;
    expect([...up.options.without!]).toContain("STORE_ADDRESS");
  });
});

describe("an update", () => {
  beforeEach(() => {
    setup(root);
    writeFileSync(join(root, ".env"), `${env()}RELEASE=${OLD}\n`);
  });

  it("saves the databases, moves to the commit and forgets older images", async () => {
    await storeWith().update(NEW);
    expect(env()).toContain(`RELEASE=${NEW}`);
    expect(server.that("export", "checkout", " build ", " up ", "npm")).toEqual([
      "docker compose run --rm -T backup export database",
      `git checkout --quiet --force --detach ${NEW}`,
      "docker compose --profile backup build core storefront backup",
      "docker compose up --detach --remove-orphans",
    ]);
  });

  it("goes back to the previous version when the new one does not start", async () => {
    server.failing = ["docker compose up"];
    await expect(storeWith().update()).rejects.toThrow("previous version again");
    expect(server.head).toBe(OLD);
    expect(env()).toContain(`RELEASE=${OLD}`);
    expect(server.that(" up ")).toHaveLength(2);
    expect(server.that("image rm", "npm")).toEqual([]);
  });

  describe("of a server with modules of its own", () => {
    const code = "local/modules/email-smtp/src/index.ts";
    const read = () => readFileSync(join(root, code), "utf8");
    const put = (version: string, text: string) => {
      const about = { name: "@moduler/module-email-smtp", version };
      write(root, "local/modules/email-smtp/package.json", JSON.stringify(about));
      write(root, code, text);
    };
    beforeEach(() => {
      server.changes = "!! local/modules/email-smtp/";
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
      server.failing = ["docker compose up"];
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
    server.failing = ["docker compose run --rm -T backup export"];
    await expect(storeWith().update(NEW)).rejects.toThrow("export");
    expect(server.that("checkout", " up ")).toEqual([]);
  });

  it.each(["main", "--force", `${NEW}; reboot`, ""])("refuses %j as a commit", async (commit) => {
    await expect(storeWith().update(commit)).rejects.toThrow("full id of a commit");
    expect(server.commands).toEqual([]);
  });

  it("keeps the last three backups of updates, and all the others", async () => {
    for (const name of ["1-update", "2-update", "3-update", "4-update", "0-manual"]) {
      mkdirSync(join(root, ".store/backups", name), { recursive: true });
    }
    await storeWith().update(NEW);
    expect(backups().filter((name) => name.endsWith("-update"))).toHaveLength(3);
    expect(backups()).toContain("0-manual");
  });
});

describe("a change of the modules on the server", () => {
  const NAME = "@moduler/module-email-post";
  const FILE = "local/modules/email-post/package.json";
  const dispose = vi.fn();
  /** Stands for the download of the package. */
  const packages = {
    prepare: vi.fn(async (_action: string, names: readonly string[]) => ({
      names: [...names],
      apply: async () => {
        write(root, FILE, "{}");
        server.changes = "!! local/modules/email-post/";
      },
      dispose,
    })),
  };
  const install = () => storeWith().change("install", [NAME], { packages });
  beforeEach(() => {
    vi.clearAllMocks();
    setup(root);
    writeFileSync(join(root, ".env"), `${env()}RELEASE=${OLD}\n`);
  });

  it("is built under a name of its own, after a backup, then replaces the store", async () => {
    await install();
    expect(env()).toMatch(new RegExp(`^RELEASE=${OLD}-[0-9a-f]{12}$`, "m"));
    expect(server.that("export", " build ", " up ", "git checkout")).toEqual([
      "docker compose run --rm -T backup export database",
      "docker compose --profile backup build core storefront backup",
      "docker compose up --detach --remove-orphans",
    ]);
    expect(backups()).toEqual([expect.stringMatching(/-modules$/)]);
    expect(existsSync(join(root, FILE))).toBe(true);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("goes away when the store does not start with it", async () => {
    server.failing = ["docker compose up"];
    await expect(install()).rejects.toThrow(/^The change failed: .+ previous version again\.$/);
    expect(existsSync(join(root, FILE))).toBe(false);
    expect(env()).toMatch(new RegExp(`^RELEASE=${OLD}$`, "m"));
    expect(server.that(" up ")).toHaveLength(2);
  });

  it("does not stop the store when it cannot be downloaded or built", async () => {
    server.failing = ["docker compose --profile backup build"];
    await expect(install()).rejects.toThrow("Nothing changed");
    expect(existsSync(join(root, FILE))).toBe(false);
    server.commands.length = 0;
    packages.prepare.mockRejectedValueOnce(new CommandError("npm did not answer."));
    await expect(install()).rejects.toThrow("npm did not answer");
    expect(server.that("export", " up ")).toEqual([]);
  });

  it("saves and builds nothing when everything is already right", async () => {
    packages.prepare.mockResolvedValueOnce({ names: [], apply: vi.fn(), dispose });
    await storeWith().change("update", [NAME], { packages, isLenient: true });
    expect(packages.prepare).toHaveBeenCalledWith("update", [NAME], true);
    expect(server.commands).toEqual([]);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("deletes the data once the new version is in service, with the version before", async () => {
    write(root, FILE, JSON.stringify({ name: NAME, version: "1.0.0" }));
    const example = "EMAIL_POST_KEY=<random>\nEMAIL_POST_PLACE=eu\nJWT_SECRET=mine\n";
    write(root, "local/modules/email-post/.env.example", example);
    const secret = /^JWT_SECRET=(.*)$/m.exec(env())![1];
    // A deployment gives the module its variables, and nothing else.
    server.state = "1 1";
    await storeWith({ EMAIL_POST_PLACE: "us" }).deploy();
    const key = /^EMAIL_POST_KEY=([0-9a-f]{64})$/m.exec(env())![1]!;
    const given = () => readFileSync(join(root, ".store/modules.env"), "utf8").trim();
    expect(given()).toBe(`EMAIL_POST_KEY=${key}\nEMAIL_POST_PLACE=us`);
    expect(env()).toContain(`JWT_SECRET=${secret}`);
    const release = /^RELEASE=(.*)$/m.exec(env())![1]!;

    const removal = {
      prepare: async () => ({
        names: [NAME],
        apply: async () => rmSync(join(root, "local/modules/email-post"), { recursive: true }),
        dispose,
      }),
    };
    server.commands.length = 0;
    await storeWith().change("remove", [NAME], { packages: removal, withData: true });
    const steps = server.that(" up ", "remove-data", "image ls");
    expect(steps[1]).toBe(
      "docker compose run --rm -T -e EMAIL_POST_KEY -e EMAIL_POST_PLACE -e RELEASE migrate medusa exec ./src/scripts/remove-data.js local/modules/email-post",
    );
    expect([steps[0], steps[2]]).toEqual([
      expect.stringContaining(" up "),
      expect.stringContaining("image ls"),
    ]);
    const { options } = server.commands.find(({ line }) => line.includes("remove-data"))!;
    expect(options.env).toEqual({
      ...{ EMAIL_POST_KEY: key, EMAIL_POST_PLACE: "us", RELEASE: release },
    });
    expect(env()).not.toContain("EMAIL_POST");
    expect(given()).toBe("");
  });

  it("keeps the variables of a module whose data could not be deleted", async () => {
    write(root, FILE, JSON.stringify({ name: NAME, version: "1.0.0" }));
    write(root, "local/modules/email-post/.env.example", "EMAIL_POST_PLACE=eu\n");
    writeFileSync(join(root, ".env"), `${env()}EMAIL_POST_PLACE=us\n`);
    server.failing = [
      "docker compose run --rm -T -e EMAIL_POST_PLACE -e RELEASE migrate medusa exec",
    ];
    await storeWith().change("remove", [NAME], { packages, withData: true });
    expect(server.that("remove-data")).toHaveLength(1);
    expect(env()).toContain("EMAIL_POST_PLACE=us");
  });

  it("never takes away what the store works with", async () => {
    server.used = "local/modules/email-post\nlocal/themes/linen";
    const remove = (...names: string[]) => storeWith().change("remove", names, { packages });
    await expect(remove("module-payment-stripe", NAME)).rejects.toThrow("turn it off");
    await expect(remove("theme-linen")).rejects.toThrow("choose another theme");
    expect(packages.prepare).not.toHaveBeenCalled();
    await remove("module-payment-stripe");
    expect(packages.prepare).toHaveBeenCalledTimes(1);
  });

  it("is refused when the images are built elsewhere", async () => {
    writeFileSync(join(root, ".env"), env().replace("IMAGE_PREFIX=", "IMAGE_PREFIX=ghcr.io/a/b"));
    await expect(install()).rejects.toThrow("built elsewhere");
    expect(server.commands).toEqual([]);
  });

  it("needs a store on this server", async () => {
    expect(await storeWith().isDeployed()).toBe(false);
    server.volumes = "store_postgres";
    expect(await storeWith().isDeployed()).toBe(true);
    rmSync(join(root, ".env"));
    expect(await storeWith().isDeployed()).toBe(false);
  });
});

describe("the pages", () => {
  const messages: string[] = [];
  const store = (variables: Record<string, string> = {}) =>
    new Store(root, server, new EnvironmentPrompter(variables), variables, (line) =>
      messages.push(line),
    );
  const steps = () =>
    server
      .that(" up ", "operator.js", " exec -T ")
      .map((line) => / up |operator\.js| exec -T /.exec(line)![0].trim());
  beforeEach(() => {
    messages.length = 0;
    setup(root);
    server.state = "12 1";
  });

  it("are prepared once the store answers, without showing the secret", async () => {
    await store().deploy();
    expect(steps()).toEqual(["up", "exec -T"]);
    const [line] = server.that(" exec -T ");
    expect(line).toContain("docker compose exec -T storefront node -e");
    expect(line).not.toContain(/^JWT_SECRET=(.*)$/m.exec(env())![1]);
    expect(messages).toContain("12 pages are ready");
  });

  it("are prepared after the operator of a new store, an update, and a return", async () => {
    server.state = "0 0";
    rmSync(join(root, ".env"));
    await store(ANSWERS).create();
    expect(steps()).toEqual(["up", "operator.js", "exec -T"]);
    server.commands.length = 0;
    await store().update(NEW);
    expect(steps()).toEqual(["up", "exec -T"]);
    server.commands.length = 0;
    server.failing = ["docker compose up"];
    await expect(store().update(NEW)).rejects.toThrow("previous version again");
    expect(steps()).toEqual(["up", "up", "exec -T"]);
  });

  it.each([
    ["does not answer", { failing: ["docker compose exec"] }],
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
    expect(messages).toContain("9 pages are ready, 1 failed, 2 left for later");
  });
});

describe("a restoration", () => {
  it("asks for the address of a store that has data, and saves it first", async () => {
    setup(root);
    await storeWith().backup();
    const [name] = backups() as [string];
    server.state = "3 1";
    await expect(storeWith().restore(name)).rejects.toThrow("MODULER_REPLACE_STORE");
    expect(server.that("import")).toEqual([]);
    await storeWith({ MODULER_REPLACE_STORE: "store.localhost" }).restore(name);
    expect(server.that("import")).toEqual(["docker compose run --rm -T backup import"]);
    expect(backups().some((other) => other.endsWith("-restore"))).toBe(true);
  });

  it("gives back the variables of a module that was removed with its data", async () => {
    setup(root);
    write(root, "local/modules/email-post/package.json", '{ "name": "module-email-post" }');
    write(root, "local/modules/email-post/.gitignore", "*");
    write(root, "local/modules/email-post/.env.example", "EMAIL_POST_KEY=<random>\n");
    setup(root);
    const [key] = /EMAIL_POST_KEY=\w{64}/.exec(env())!;
    await storeWith().backup();
    const [name] = backups() as [string];
    rmSync(join(root, "local/modules/email-post"), { recursive: true });
    forgetVariables(root, ["EMAIL_POST_KEY"]);
    await storeWith().restore(name);
    expect(env()).toContain(key);
  });

  describe("on a server without the modules of the backup", () => {
    const FILE = "local/modules/email-post/package.json";
    const ABOUT = JSON.stringify({ name: "@moduler/module-email-post", version: "1.0.0" });
    const latest = () =>
      storeWith({ RESTIC_REPOSITORY: "s3:bucket", MODULER_RESTORE: "latest" }).deploy();
    beforeEach(() => {
      setup(root);
      server.nightly = { [FILE]: ABOUT };
    });

    it("takes them from the backup, and builds the store with them before it starts", async () => {
      await latest();
      expect(readFileSync(join(root, FILE), "utf8")).toBe(ABOUT);
      const steps = server.that("backup code", "package-lock-only", " build ", " import ", " up ");
      expect(steps.map((line) => / code|lock-only| build | import | up /.exec(line)![0])).toEqual([
        " build ",
        " code",
        "lock-only",
        " build ",
        " import ",
        " up ",
      ]);
    });

    it("keeps those that it has, and gives up before the data when npm refuses", async () => {
      server.failing = ["npm install"];
      await expect(latest()).rejects.toThrow("npm install");
      expect(existsSync(join(root, FILE))).toBe(false);
      expect(server.that(" import ")).toEqual([]);
      write(root, FILE, "{}");
      await latest();
      expect(readFileSync(join(root, FILE), "utf8")).toBe("{}");
    });
  });

  it.each(["../../etc", "missing"])("refuses the backup %j", async (name) => {
    setup(root);
    await expect(storeWith().restore(name)).rejects.toThrow("There is no backup");
  });
});
