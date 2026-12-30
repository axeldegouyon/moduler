import { describe, expect, it } from "vitest";
import { COMMANDS, HelpRequest, readCommand } from "../cli/src/commands.ts";
import { CommandError } from "../cli/src/errors.ts";

const helpOf = (...args: string[]) => {
  try {
    readCommand(args);
  } catch (error) {
    if (error instanceof HelpRequest) return error.message;
  }
  throw new Error("no help");
};

describe("the commands", () => {
  it("take the flags again and again, by their name or their letter", () => {
    const given = readCommand([
      "add",
      "-m",
      "payment-stripe",
      "--module",
      "cdn-fastly",
      "-t=linen",
    ]);
    expect(given.command).toBe("add");
    expect(given.all("module")).toEqual(["payment-stripe", "cdn-fastly"]);
    expect(given.all("theme")).toHaveLength(1);
    expect(given.has("no-questions")).toBe(false);
    const update = readCommand(["update", "-s", "a".repeat(40)]);
    expect([update.has("store"), update.arguments]).toEqual([true, ["a".repeat(40)]]);
  });

  it.each([
    [["remove-all"], 'no command "remove-all"'],
    [["constructor"], "no command"],
    [["add", "payment-stripe"], "such as --module payment-stripe"],
    [["add", "-m"], "./moduler add --help"],
    [["add", "--page", "x"], "./moduler add --help"],
    [["deactivate", "--theme", "linen"], "./moduler deactivate --help"],
    [["list", "--module", "email"], "one word too many"],
    [["backup", "one.zip", "two.zip"], '"two.zip" is one word too many'],
  ])("refuse %j", (args, message) => {
    expect(() => readCommand(args)).toThrow(CommandError);
    expect(() => readCommand(args)).toThrow(message);
  });

  it("explain themselves", () => {
    for (const args of [[], ["-h"], ["--help"], ["help"]]) {
      for (const name of Object.keys(COMMANDS)) expect(helpOf(...args)).toContain(`\n  ${name} `);
    }
    expect(helpOf("update", "-h")).toMatch(/^Usage: \.\/moduler update \[flags\] \[commit\]\n/);
    for (const [name, { flags, examples }] of Object.entries(COMMANDS)) {
      const help = helpOf(name, "--help");
      for (const flag of Object.keys(flags)) expect(help).toContain(`--${flag}`);
      // A terminal of 100 columns shows each line in one piece.
      expect(Math.max(...help.split("\n").map((line) => line.length))).toBeLessThanOrEqual(100);
      for (const example of examples) {
        expect(readCommand(example.split(" ")).command).toBe(name);
      }
    }
  });
});
