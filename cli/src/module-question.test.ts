import { beforeEach, describe, expect, it, vi } from "vitest";
import { askModules } from "./module-question.ts";
import type { CatalogEntry } from "./packages.ts";
import { type ChoiceQuestion, EnvironmentPrompter, type Prompter } from "./prompter.ts";

const entry = (name: string, more: Partial<CatalogEntry> = {}): CatalogEntry => ({
  ...{ name: `@moduler/${name}`, folder: name.replace("module-", "local/modules/") },
  ...{ description: "", version: null, latest: "1.0.0", next: null, state: "available", ...more },
});
const search = vi.fn(async () => [
  entry("module-email-smtp"),
  entry("module-payment-post", { latest: "2.0.0" }),
  entry("module-payment-sandbox"),
  entry("module-cdn-fastly", { state: "installed" }),
  entry("module-cdn-late", { latest: null, next: "2.0.0" }),
  entry("theme-linen", { folder: "local/themes/linen" }),
]);
let asked: ChoiceQuestion[] = [];
let answers: Record<string, string> = {};
const answerTo = (question: ChoiceQuestion) => {
  asked.push(question);
  return answers[question.label] ?? question.current!;
};
const prompter = {
  isInteractive: true,
  choice: async (question: ChoiceQuestion) => answerTo(question),
  choices: async (question: ChoiceQuestion) => answerTo(question).split(","),
} as unknown as Prompter;
const log = vi.fn();

describe("the first modules of a store", () => {
  const optionsOf = () => asked.map(({ label, options }) => [label, Object.keys(options)]);
  beforeEach(() => {
    asked = [];
    answers = {};
  });

  it("are chosen in each family, among those that it can have, and none by default", async () => {
    expect(await askModules(prompter, { search }, log)).toEqual([]);
    expect(optionsOf()).toEqual([
      ["Payment", ["none", "payment-post"]],
      ["Emails", ["none", "email-smtp"]],
    ]);
    asked = [];
    answers = {
      Emails: "email-smtp",
      Payment: "payment-sandbox,payment-post",
    };
    expect(await askModules(prompter, { search }, log, true)).toEqual([
      "@moduler/module-payment-sandbox",
      "@moduler/module-payment-post",
      "@moduler/module-email-smtp",
    ]);
    expect(optionsOf()).toEqual([
      ["Payment", ["none", "payment-post", "payment-sandbox"]],
      ["Emails", ["none", "email-smtp"]],
    ]);
  });

  it("wait when npm does not answer, or has none", async () => {
    search.mockRejectedValueOnce(new Error("no network")).mockResolvedValueOnce([]);
    expect(await askModules(prompter, { search }, log)).toEqual([]);
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining("./moduler add --module"));
    expect(await askModules(prompter, { search }, log)).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("come from the environment when nobody is asked", async () => {
    search.mockClear();
    const silent = (text?: string) =>
      askModules(new EnvironmentPrompter({ MODULER_MODULES: text }), { search }, log);
    expect(await silent()).toEqual([]);
    expect(await silent("email-smtp, @you/module-cdn-own")).toEqual([
      ...["@moduler/module-email-smtp", "@you/module-cdn-own"],
    ]);
    await expect(silent("theme-linen")).rejects.toThrow("is no module");
    expect(search).not.toHaveBeenCalled();
  });
});
