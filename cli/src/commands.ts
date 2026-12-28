import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { CommandError } from "./env-file.ts";

/** The letters of the flags that have one. */
const SHORTS: Readonly<Record<string, string>> = {
  module: "m",
  theme: "t",
  product: "p",
  page: "g",
  category: "c",
  account: "a",
  feature: "f",
  store: "s",
  server: "r",
  external: "e",
  "delete-data": "d",
  help: "h",
};

/** What a flag is for. One with a value can be repeated. */
interface Flag {
  /** What follows it, such as `<name>`; nothing for a switch. */
  value?: string;
  about: string;
}

/** What `--help` says of a command, and what the command accepts. */
interface Command {
  /** One line, for the list of the commands. */
  summary: string;
  /** What follows the flags, without one of its own. */
  argument?: string;
  about: string;
  flags: Readonly<Record<string, Flag>>;
  examples: readonly string[];
}

const SILENT = { about: "Take the answers from environment variables, and ask nothing" };
const MODULE = { value: "<name>", about: "A module, such as email-smtp" };
const THEME = { value: "<name>", about: "A theme, such as linen" };
const PRODUCT = { value: "<id>", about: "A product: its id, or its name in an address" };
const PAGE = { value: "<id>", about: "A page: its id, or its address, such as our-story" };
const fileOf = (what: string): Flag => ({ value: "<file.json>", about: `The file of the ${what}` });
const CONTENT = {
  category: fileOf("categories"),
  product: fileOf("products"),
  page: fileOf("pages"),
  account: fileOf("customers and the operators: it holds personal data"),
};

/** Every command, in the order in which a store needs them. */
export const COMMANDS = {
  setup: {
    summary: "prepare a server, then a store",
    about: `--server installs Docker and Node.js, and lets the admin of the store add and update its
modules. It is for Debian and Ubuntu, and asks for the password of an administrator.
--store asks what the store needs, and writes local/.env. Run it again to change an answer.`,
    flags: {
      server: { about: "Install what the server lacks" },
      store: { about: "Answer the questions about the store" },
      "no-questions": SILENT,
    },
    examples: ["setup --server", "setup --store"],
  },
  deploy: {
    summary: "build the store and start it, or apply a new setup",
    about: `The first time, it asks for the email and the password of the first operator.
Nothing changes in the store that runs when the build fails.`,
    flags: { "no-questions": SILENT },
    examples: ["deploy"],
  },
  update: {
    summary: "move the store, its modules and its themes to their last versions",
    argument: "[commit]",
    about: `Everything that is named comes with one build. The store comes back as it was when its new
version does not answer. --store moves to the last commit of the main branch, or to the
one that is given.`,
    flags: {
      store: { about: "The store itself" },
      module: MODULE,
      theme: THEME,
      all: { about: "The store, every module and every theme" },
    },
    examples: ["update --store", "update -m email-smtp -t linen", "update --all"],
  },
  add: {
    summary: "install modules and themes",
    about: `They come from npm, or from the .zip file of another author. Everything that is named comes
with one build. Then use them: ./moduler activate, or the admin.`,
    flags: {
      module: { value: "<name>", about: "A module, such as email-smtp, or its .zip file" },
      theme: { value: "<name>", about: "A theme, such as linen, or its .zip file" },
    },
    examples: ["add -m payment-stripe -m email-smtp", "add --theme ./theme-harbour-1.0.0.zip"],
  },
  remove: {
    summary: "remove modules, themes and content",
    about: `A module that is active, or the theme of the store, must be replaced first.
A category leaves its products, and what is under it goes one level up. A customer leaves
their orders; --privacy erases everything else that names them, as the law lets them ask.`,
    flags: {
      module: MODULE,
      theme: THEME,
      product: PRODUCT,
      page: PAGE,
      category: { value: "<id>", about: "A category: its id, or its name in an address" },
      account: { value: "<id>", about: "A customer or an operator: an id, or an email" },
      privacy: { about: "With --account: erase the data of the customer too" },
      "delete-data": { about: "With --module or --theme: delete its data, without a question" },
    },
    examples: ["remove -m email-smtp", "remove -c cups", "remove -a ada@example.com --privacy"],
  },
  activate: {
    summary: "use modules, a theme or features, and publish products and pages",
    about: `It takes effect at once. The account of a module is in the admin.
"-m email-none" uses no module of a family.`,
    flags: {
      module: MODULE,
      theme: THEME,
      product: PRODUCT,
      page: PAGE,
      feature: { value: "<name>", about: "reviews, affiliates, subscriptions or oneClickBuy" },
    },
    examples: ["activate -m payment-stripe -t linen", "activate -p blue-mug -f reviews"],
  },
  deactivate: {
    summary: "stop using them, and keep everything",
    about: `It takes effect at once. A store always shows one theme: activate another one instead.`,
    flags: {
      module: MODULE,
      product: PRODUCT,
      page: PAGE,
      feature: { value: "<name>", about: "reviews, affiliates, subscriptions or oneClickBuy" },
    },
    examples: ["deactivate -m payment-stripe", "deactivate -p blue-mug"],
  },
  list: {
    summary: "show what the store has",
    about: "Each line starts with what the other commands take.",
    flags: {
      module: { about: "The modules, with their versions" },
      theme: { about: "The themes, with their versions" },
      product: { about: "The products" },
      category: { about: "The categories" },
      page: { about: "The pages" },
      account: { about: "The operators and the customers" },
      feature: { about: "The features, on or off" },
    },
    examples: ["list -m -t", "list --product"],
  },
  import: {
    summary: "add content to the store, or update it, from files",
    about: `Each file holds one type of content, with its pictures next to it. Nothing is removed. A
product comes without the categories that the store does not have.`,
    flags: CONTENT,
    examples: ["import -c categories.json -p products.json"],
  },
  export: {
    summary: "write the content of the store to files",
    about: "The pictures go next to each file, in a folder. No file is replaced.",
    flags: CONTENT,
    examples: ["export -p products.json -a accounts.json"],
  },
  backup: {
    summary: "save the store and all its data",
    argument: "[file.zip]",
    about: `It writes a .zip file, in local/backups/ by default. The file holds the secrets of the store
and is not encrypted: keep it in a safe place.`,
    flags: { external: { about: "Send it off this server instead, encrypted, as every night" } },
    examples: ["backup", "backup /media/disk/shop.zip", "backup --external"],
  },
  restore: {
    summary: "put a backup in place of the data",
    argument: "[file.zip]",
    about: `The last one of local/backups/ by default. The data of now is saved first. It also moves a
store to a new server.`,
    flags: { external: { about: "Take the last one that is off this server" } },
    examples: ["restore", "restore /media/disk/shop.zip", "restore --external"],
  },
  pack: {
    summary: "check a module or a theme, and write its .zip file for other stores",
    argument: "<folder> [file.zip]",
    about: "The file goes in the current folder by default.",
    flags: {},
    examples: ["pack local/modules/email-own"],
  },
  apply: {
    summary: "do what the admin asks for, then stop",
    about: "The server runs it by itself when the admin needs it: see setup --server.",
    flags: {
      "allow-unsigned": {
        about: "Take packages that npm did not sign, from a registry of your own",
      },
    },
    examples: ["apply"],
  },
} as const satisfies Record<string, Command>;
export type CommandName = keyof typeof COMMANDS;

/** What an operator typed, once checked. */
export interface Given {
  command: CommandName;
  /** The values of a flag, in order; none when it is missing. */
  all(flag: string): string[];
  /** @returns Whether a switch is there. */
  has(flag: string): boolean;
  /** What follows the flags. */
  arguments: string[];
}

/** Raised when the operator only needs to read how a command works. */
export class HelpRequest extends Error {}

/**
 * Read what the operator typed.
 *
 * @param args What follows `./moduler`.
 * @returns The command.
 * @throws {HelpRequest} With the help, if that is what they ask for.
 * @throws {CommandError} If there is no such command, or it does not work like this.
 */
export function readCommand(args: readonly string[]): Given {
  const [name = "", ...rest] = args;
  if (["", "help", "-h", "--help"].includes(name)) throw new HelpRequest(overview());
  if (!Object.hasOwn(COMMANDS, name)) {
    const names = Object.keys(COMMANDS).join(", ");
    throw new CommandError(`There is no command "${name}". Those that exist: ${names}.`);
  }
  const command: Command = COMMANDS[name as CommandName];
  const flags = { ...command.flags, help: { about: "Show this help" } };
  const options: ParseArgsOptionsConfig = Object.fromEntries(
    Object.entries(flags).map(([flag, { value }]: [string, Flag]) => [
      flag,
      {
        ...(SHORTS[flag] && { short: SHORTS[flag] }),
        ...(value ? { type: "string" as const, multiple: true } : { type: "boolean" as const }),
      },
    ]),
  );
  const refuse = (message: string) =>
    new CommandError(`${message}\nTo see how it works: ./moduler ${name} --help`);
  const parsed = (() => {
    try {
      return parseArgs({ args: rest, options, allowPositionals: true });
    } catch (error) {
      const [message] = (error as Error).message.split(/(?<=[^.])\. To specify a positional/);
      throw refuse(message!);
    }
  })();
  const { values, positionals } = parsed;
  if (values.help) throw new HelpRequest(helpOf(name, command, flags));
  const most = command.argument?.split(" ").length ?? 0;
  const extra = positionals[most];
  if (extra !== undefined) {
    const valued = Object.entries(command.flags).find(([, { value }]) => value)?.[0];
    const hint = valued ? ` Name each thing after its flag, such as --${valued} ${extra}.` : "";
    throw refuse(`"${extra}" is one word too many.${hint}`);
  }
  return {
    command: name as CommandName,
    all: (flag) => (values[flag] as string[] | undefined) ?? [],
    has: (flag) => Boolean(values[flag]),
    arguments: positionals,
  };
}

/** @returns The list of the commands. */
function overview(): string {
  const lines = Object.entries(COMMANDS).map(
    ([name, { summary }]) => `  ${name.padEnd(12)}${summary}`,
  );
  return `Usage: ./moduler <command> [flags]

${lines.join("\n")}

To see how a command works: ./moduler <command> --help`;
}

/** @returns How a command works. */
function helpOf(name: string, { argument, about, examples }: Command, flags: Command["flags"]) {
  const rows = Object.entries(flags).map(([flag, { value, about: use }]) => {
    const short = SHORTS[flag] ? `-${SHORTS[flag]}, ` : "    ";
    return [`  ${short}--${flag}${value ? ` ${value}` : ""}`, use] as const;
  });
  const width = Math.max(...rows.map(([start]) => start.length)) + 2;
  return [
    `Usage: ${["./moduler", name, "[flags]", argument].filter(Boolean).join(" ")}`,
    `\n${about}\n`,
    ...rows.map(([start, use]) => `${start.padEnd(width)}${use}`),
    `\nFor example:`,
    ...examples.map((example) => `  ./moduler ${example}`),
  ].join("\n");
}
