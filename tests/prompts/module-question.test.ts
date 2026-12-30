import { beforeEach, describe, expect, it, vi } from "vitest";
import { askModules } from "../../cli/src/prompts/module-question.ts";
import type { CatalogEntry } from "../../cli/src/packages/packages.ts";
import {
  type ChoiceQuestion,
  EnvironmentPrompter,
  type Prompter,
} from "../../cli/src/prompts/prompter.ts";

const entry = (name: string, more: Partial<CatalogEntry> = {}): CatalogEntry => ({
  ...{ name: `@moduler/${name}`, folder: name.replace("module-", "local/modules/") },
  ...{ description: "", version: null, latest: "1.0.0", next: null, state: "available", ...more },
});
const search = vi.fn(async () => [
  entry("module-email-pigeon"),
  entry("module-product-physical"),
  entry("module-reviews"),
  entry("module-payment-post", { latest: "2.0.0" }),
  entry("module-payment-wire"),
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

  it("are chosen in each family, among those that it can have", async () => {
    // A new store sells products that are delivered, and the rest is up to its operator.
    expect(await askModules(prompter, { search }, log)).toEqual([
      "@moduler/module-product-physical",
    ]);
    expect(optionsOf()).toEqual([
      ["What the store sells", ["none", "product-physical"]],
      ["What the store does", ["none", "reviews"]],
      ["Payment", ["none", "payment-post", "payment-wire"]],
      ["Emails", ["none", "email-pigeon"]],
    ]);
    answers = {
      "What the store sells": "none",
      Emails: "email-pigeon",
      Payment: "payment-wire,payment-post",
    };
    expect(await askModules(prompter, { search }, log)).toEqual([
      "@moduler/module-payment-wire",
      "@moduler/module-payment-post",
      "@moduler/module-email-pigeon",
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
    expect(await silent()).toEqual(["@moduler/module-product-physical"]);
    expect(await silent("none")).toEqual([]);
    expect(await silent("payment-stripe, @you/module-cdn-own")).toEqual([
      ...["@moduler/module-payment-stripe", "@you/module-cdn-own"],
    ]);
    await expect(silent("theme-linen")).rejects.toThrow("is no module");
    expect(search).not.toHaveBeenCalled();
  });
});
