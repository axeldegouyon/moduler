import { EMAIL_MODELS, SETTINGS } from "@modulerjs/config";
import { describe, expect, it } from "vitest";
import { ADMIN_TEXTS, adminTextsFor } from "./admin.js";
import { DOCUMENTS, documentTextsFor } from "./documents.js";
import { copiesFor, type EmailCopies, type EmailCopy, EMAILS, PLACEHOLDER } from "./emails.js";
import { directionOf, languageOf, type Text, translator } from "./index.js";
import { createMessages, INTERFACES } from "./interface.js";

/** @param text A text. @returns Its forms. */
function formsOf(text: Text): string[] {
  if (typeof text === "string") return [text];
  return Object.entries(text).flatMap(([form, words]) => (form === "by" ? [] : [words]));
}

const placeholdersOf = (text: string) => [...text.matchAll(PLACEHOLDER)].map(([all]) => all).sort();

/** @param copies The emails of a language. @returns Every text of them, with where it is. */
function linesOf(copies: EmailCopies): [string, string][] {
  return Object.keys(EMAIL_MODELS).flatMap((name) => {
    const steps = [copies[name as keyof typeof EMAIL_MODELS]].flat() as EmailCopy[];
    return steps.flatMap(({ subject, text, action }, step) =>
      [subject, ...text, action ?? ""].map((line, index): [string, string] => [
        `${name}.${step}.${index}`,
        line,
      ]),
    );
  });
}

describe.each(Object.keys(INTERFACES))("the language %s", (language) => {
  it.each([
    ["interface", INTERFACES],
    ["admin", ADMIN_TEXTS],
    ["documents", DOCUMENTS],
  ] as const)("has every text of the %s, with the same values as English", (_part, languages) => {
    const english: Readonly<Record<string, Text>> = languages.en!;
    const texts: Readonly<Record<string, Text>> = languages[language]!;
    expect(Object.keys(texts)).toEqual(Object.keys(english));
    for (const [key, text] of Object.entries(texts)) {
      const wanted = new Set(formsOf(english[key]!).flatMap(placeholdersOf));
      const forms = formsOf(text);
      expect(new Set(forms.flatMap(placeholdersOf)), key).toEqual(wanted);
      for (const form of forms) expect(form.trim(), key).toBe(form);
      expect(forms.every(Boolean), key).toBe(true);
    }
  });

  it("names every setting of the admin, and its group", () => {
    const named = Object.keys(ADMIN_TEXTS[language]!);
    const keys = SETTINGS.map(({ key }) => `setting.${key}`);
    const groups = SETTINGS.map(({ key }) => `settingGroup.${key.split(".")[0]}`);
    expect(named.filter((key) => key.startsWith("setting."))).toEqual(keys);
    expect(named.filter((key) => key.startsWith("settingGroup."))).toEqual([...new Set(groups)]);
  });

  it("has a form for every small number of its plurals", () => {
    const rules = new Intl.PluralRules(language);
    const categories = new Set(Array.from({ length: 200 }, (_, count) => rules.select(count)));
    for (const texts of [INTERFACES[language]!, ADMIN_TEXTS[language]!]) {
      for (const [key, text] of Object.entries<Text>(texts)) {
        if (typeof text !== "string")
          expect(Object.keys(text), key).toEqual(expect.arrayContaining([...categories]));
      }
    }
  });

  it("has every email, with the same values as English", () => {
    const lines = linesOf(EMAILS[language]!);
    const english = linesOf(EMAILS.en!);
    expect(lines.map(([where]) => where)).toEqual(english.map(([where]) => where));
    lines.forEach(([where, line], index) => {
      expect(placeholdersOf(line), where).toEqual(placeholdersOf(english[index]![1]));
      expect(Boolean(line), where).toBe(Boolean(english[index]![1]));
    });
  });
});

describe("the texts of the invoices", () => {
  it("follow the language of a locale, and are in English for the others", () => {
    expect(documentTextsFor("fr-BE")).toEqual(DOCUMENTS.fr);
    expect(documentTextsFor("ja")).toEqual(DOCUMENTS.en);
  });
});

describe("texts", () => {
  it("chooses the form of a plural by the rules of the locale", () => {
    const texts = {
      days: { by: "n", one: "{n} день", few: "{n} дня", many: "{n} дней", other: "?" },
    };
    const t = translator(texts, "ru");
    expect([1, 3, 5, 21].map((n) => t("days", { n }))).toEqual([
      "1 день",
      "3 дня",
      "5 дней",
      "21 день",
    ]);
  });

  it("uses the general form when a language has none for the number", () => {
    const t = translator({ days: { by: "n", other: "{n} days" } }, "en");
    expect(t("days", { n: 1 })).toBe("1 days");
  });

  it("leaves a placeholder without a value visible", () => {
    expect(translator({ hello: "Hello {name}" }, "en")("hello")).toBe("Hello {name}");
  });

  it("puts the store's texts over those of the language", () => {
    const messages = createMessages("fr-BE", { "cart.title": "Mon sac" });
    expect(messages["cart.title"]).toBe("Mon sac");
    expect(messages["common.close"]).toBe("Fermer");
    expect(createMessages("xx")["common.close"]).toBe("Close");
  });

  it("uses English for a language without emails or admin texts", () => {
    expect(copiesFor("xx").order_placed).toBe(EMAILS.en!.order_placed);
    expect(adminTextsFor("xx")).toBe(ADMIN_TEXTS.en);
  });

  it("puts a store's own email over the default one", () => {
    const own = { subject: "Merci", text: ["Merci"] };
    const copies = copiesFor("fr-BE", { fr: { order_placed: own } });
    expect(copies.order_placed).toBe(own);
    expect(copies.order_shipped).toBe(EMAILS.fr!.order_shipped);
  });

  it("knows the language and the direction of a locale", () => {
    expect(languageOf("fr-BE")).toBe("fr");
    expect([directionOf("ar-EG"), directionOf("fr")]).toEqual(["rtl", "ltr"]);
  });
});
