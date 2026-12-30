import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandError } from "../../cli/src/errors.ts";
import type { PackageTask } from "../../cli/src/packages/packages.ts";
import { EnvironmentPrompter, type Prompter } from "../../cli/src/prompts/prompter.ts";
import { StoreSetup } from "../../cli/src/store/store-setup.ts";

const EXAMPLE = `MODULER_SIGNING_SECRET=<random>
STORE_ADDRESS=store.localhost
ADMIN_ADDRESS=admin.localhost
COMPOSE_PROFILES=
IMAGE_PREFIX=
DATABASE_URL=
MODULER_LANGUAGE=en
MODULER_STORE_NAME=
MODULER_COMPANY_COUNTRY=
# HTTP_PORT=80
`;
let root: string;
/** The volumes of Docker. */
let volumes: string;
/** The names of the variables that were asked for. */
let asked: string[];
let sections: string[];
const lines: string[] = [];
const packages = {
  search: vi.fn(async () => []),
  list: vi.fn(() => []),
  hasTheme: vi.fn(() => true),
  change: vi.fn(async (_tasks: readonly PackageTask[]) => true),
};
const run = vi.fn(async (_command: readonly string[]) => volumes);
const env = () => readFileSync(join(root, "local/.env"), "utf8");

/** Someone who answers some questions, and keeps the current answer of the others. */
const person = (answers: Record<string, string>): Prompter => ({
  isInteractive: true,
  text: async ({ name, current = "", isOptional }) => {
    asked.push(name);
    const answer = answers[name] ?? current;
    if (answer === "stop") throw new CommandError("Stopped");
    return answer || (isOptional ? "" : `my ${name}`);
  },
  choice: async ({ name, current }) => {
    asked.push(name);
    return name === "MODULER_SECTION" ? sections.shift()! : (answers[name] ?? current!);
  },
  choices: async ({ name }) => {
    asked.push(name);
    return [];
  },
});
const setup = (
  prompter: Prompter,
  { isDeveloper = false, variables = {} }: { isDeveloper?: boolean; variables?: object } = {},
) =>
  new StoreSetup({
    ...{ root, runner: { run }, prompter, packages, isDeveloper },
    variables: variables as Record<string, string>,
    log: (line) => lines.push(line),
  }).run();
const silent = (variables: Record<string, string>) =>
  setup(new EnvironmentPrompter(variables), { variables });

beforeEach(() => {
  vi.clearAllMocks();
  root = mkdtempSync(join(tmpdir(), "setup-"));
  mkdirSync(join(root, "local"));
  writeFileSync(join(root, ".env.example"), EXAMPLE);
  volumes = "";
  asked = [];
  sections = [];
  lines.length = 0;
});
afterEach(() => rmSync(root, { recursive: true }));

describe("the setup of a store", () => {
  it("asks everything, writes the answers, and says what comes next", async () => {
    packages.hasTheme.mockReturnValueOnce(false);
    await setup(person({ STORE_ADDRESS: "shop.example.com", MODULER_LANGUAGE: "fr" }));
    expect(asked).toEqual(
      expect.arrayContaining(["MODULER_STORE_NAME", "DATABASE_URL", "COMPOSE_PROFILES"]),
    );
    expect(env()).toContain("MODULER_LANGUAGE=fr");
    expect(env()).toContain("ADMIN_ADDRESS=admin.shop.example.com");
    expect(env()).toMatch(/^MODULER_SIGNING_SECRET=[0-9a-f]{64}$/m);
    expect(packages.change).toHaveBeenCalledWith([{ action: "install", source: "theme-linen" }]);
    expect(lines.at(-1)).toBe("Next: ./moduler deploy");
  });

  it("writes nothing before the last answer, and starts from the answers of before", async () => {
    await expect(setup(person({ DATABASE_URL: "stop" }))).rejects.toThrow("Stopped");
    expect(existsSync(join(root, "local/.env"))).toBe(false);
    await setup(person({ MODULER_STORE_NAME: "Harbour" }));
    const before = env();
    await setup(person({}));
    expect(env()).toBe(before);
  });

  it("only asks what the operator wants to change in a store that runs", async () => {
    await setup(person({}));
    volumes = "store_postgres";
    asked = [];
    sections = ["addresses", "other", "done"];
    await setup(
      person({
        STORE_ADDRESS: "shop.example.com",
        MODULER_VARIABLE: "HTTP_PORT",
        HTTP_PORT: "8080",
      }),
    );
    expect(asked).toEqual([
      ...["MODULER_SECTION", "STORE_ADDRESS", "ADMIN_ADDRESS", "MODULER_SECTION"],
      ...["MODULER_VARIABLE", "HTTP_PORT", "MODULER_SECTION"],
    ]);
    expect(env()).toMatch(/^STORE_ADDRESS=shop.example.com$[^]*^HTTP_PORT=8080$/m);
  });

  it("refuses to guess the secrets of data whose variables are lost", async () => {
    volumes = "store_postgres\nstore_caddy";
    await expect(setup(person({}))).rejects.toThrow("local/.env is missing");
    expect(asked).toEqual([]);
    volumes = "store_caddy";
    await setup(person({}));
  });

  it("asks a developer for the store only, and installs what it chose", async () => {
    const answers = { MODULER_MODULES: "payment-stripe" };
    const prompter = { ...person({}), isInteractive: false, text: person(answers).text };
    await setup(prompter, { isDeveloper: true });
    expect(asked).not.toContain("STORE_ADDRESS");
    expect(run.mock.calls.map(([command]) => command[0])).toEqual(["npm"]);
    expect(packages.change).toHaveBeenCalledWith([
      { action: "install", source: "@moduler/module-payment-stripe" },
    ]);
  });

  it("takes everything from the environment when nobody is asked", async () => {
    await silent({ HTTP_PORT: "8080", OTHER: "x", MODULER_STORE_NAME: "Harbour" });
    expect(packages.change).toHaveBeenCalledOnce();
    packages.change.mockClear();
    expect(env()).toContain("HTTP_PORT=8080");
    expect(env()).toContain("MODULER_STORE_NAME=Harbour");
    expect(env()).not.toContain("OTHER");
    await expect(silent({ STORE_ADDRESS: "https://x" })).rejects.toThrow("Set STORE_ADDRESS");
    expect(env()).toContain("STORE_ADDRESS=store.localhost");
    const wrong = silent({ STORE_ADDRESS: "a.example.com", MODULER_MODULES: "theme-linen" });
    await expect(wrong).rejects.toThrow('"theme-linen" is no module');
    expect(env()).toContain("STORE_ADDRESS=store.localhost");
    // Those of a registry have the modules of the repository.
    await silent({ IMAGE_PREFIX: "ghcr.io/a/b", MODULER_MODULES: "payment-stripe" });
    expect(packages.change).not.toHaveBeenCalled();
  });
});
