import {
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
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CommandError } from "./env-file.js";
import { EnvironmentPrompter } from "./prompter.js";
import type { Runner, RunOptions } from "./runner.js";
import { setup } from "./setup.js";
import { Store } from "./store.js";

const EXAMPLE = `JWT_SECRET=
MEDUSA_DB_PASSWORD=
STORE_ADDRESS=store.localhost
ADMIN_ADDRESS=admin.localhost
COMPOSE_PROFILES=
IMAGE_PREFIX=
EXTERNAL_DATABASE_URL=
RESTIC_REPOSITORY=
SMTP_PASSWORD=
# STORE_EMAIL_SMTP_PORT=
# COMPOSE_PROJECT_NAME=
`;
const ANSWERS = {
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
  ["backend", "worker", "storefront"].map((Service) => ({ Service, Health: "healthy" })),
);

/** A server that records what it is asked to run. */
class FakeServer implements Runner {
  readonly commands: { line: string; options: RunOptions }[] = [];
  volumes = "";
  state = "0 0";
  head = OLD;
  /** The start of the commands that fail once, and what happens then. */
  failing: string[] = [];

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
    if (line.startsWith("git checkout")) this.head = command.at(-1)!;
    if (line === "git rev-parse HEAD") return Promise.resolve(this.head);
    if (line === "git rev-parse origin/HEAD") return Promise.resolve(NEW);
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
    writeFileSync(join(root, ".env.example"), `${EXAMPLE}REDIS_PASSWORD=\n`);
    expect(setup(root).added).toEqual(["REDIS_PASSWORD"]);
    expect(env()).toMatch(new RegExp(`^${before.split("\n")[0]}$`, "m"));
    expect(env()).toMatch(/^REDIS_PASSWORD=[0-9a-f]{64}$/m);
  });
});

describe("a new store", () => {
  it("writes the answers, starts, then creates the operator without keeping the password", async () => {
    await storeWith({ ...ANSWERS, MODULER_SAMPLE_PRODUCTS: "yes" }).create();
    expect(env()).not.toContain("Harbour");
    const { options } = server.commands.find(({ line }) => line.includes(" up "))!;
    expect(JSON.parse(options.env!.SETUP_SETTINGS!)).toEqual({
      "identity.name": "Harbour Lane",
      "identity.supportEmail": "help@example.com",
      "identity.legalEntity.name": "Harbour SAS",
      "identity.legalEntity.address": "1 Rue Haute, Lyon",
      "identity.legalEntity.country": "fr",
    });
    expect(env()).toContain("ADMIN_ADDRESS=admin.shop.example.com");
    expect(env()).toContain("STORE_PAYMENTS_PROVIDERS=system");
    expect(env()).toContain(`RELEASE=${OLD}`);
    expect(env()).not.toContain("a long password");
    const steps = server.that(" build ", " up ", "operator.js", "demo.js");
    expect(steps.map((line) => / build | up |operator\.js|demo\.js/.exec(line)![0].trim())).toEqual(
      ["build", "up", "operator.js", "demo.js"],
    );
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
    expect(readdirSync(root)).toEqual([".env.example"]);
    expect(server.that(" up ", " down ")).toEqual([]);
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
      const EXTERNAL_DATABASE_URL = "postgres://db.example.com/store";
      const line = `EXTERNAL_DATABASE_URL=${EXTERNAL_DATABASE_URL}`;
      writeFileSync(join(root, ".env"), env().replace("EXTERNAL_DATABASE_URL=", line));
      const answers = {
        ...ANSWERS,
        EXTERNAL_DATABASE_URL,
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
    expect(server.commands.some(({ options }) => options.env?.SETUP_SETTINGS)).toBe(false);
  });

  it("fills an empty database with the first settings and the operator", async () => {
    setup(root);
    await expect(storeWith().deploy()).rejects.toThrow("MODULER_STORE_NAME");
    expect(server.that(" up ")).toEqual([]);
    await storeWith(ANSWERS).deploy();
    const { options } = server.commands.find(({ line }) => line.includes(" up "))!;
    expect(options.env!.SETUP_SETTINGS).toContain("Harbour Lane");
    expect(server.that("operator.js")).toHaveLength(1);
  });

  it("restores the nightly backup into an empty database, with the apps stopped", async () => {
    setup(root);
    await storeWith({ RESTIC_REPOSITORY: "s3:bucket", MODULER_RESTORE: "latest" }).deploy();
    expect(server.that(" rm --stop", "import", "tar", " up ")).toEqual([
      "docker compose rm --stop --force backend worker storefront",
      "docker compose run --rm -T backup import latest",
      "docker compose run --rm -T --no-deps --entrypoint tar migrate x -C /app/apps/backend/.medusa/server/static",
      "docker compose up --detach --remove-orphans",
    ]);
    expect(server.that("operator.js")).toEqual([]);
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
      "docker compose run --rm -T backup export databases",
      `git checkout --quiet --detach ${NEW}`,
      "docker compose --profile backup build backend storefront backup",
      "docker compose up --detach --remove-orphans",
      "npm run --silent tools",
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

  it.each(["../../etc", "missing"])("refuses the backup %j", async (name) => {
    setup(root);
    await expect(storeWith().restore(name)).rejects.toThrow("There is no backup");
  });
});
