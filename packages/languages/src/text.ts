/** A text whose words change with a number, for example `1 item` and `3 items`. */
export interface PluralText {
  /** The placeholder that holds the number. */
  readonly by: string;
  readonly zero?: string;
  readonly one?: string;
  readonly two?: string;
  readonly few?: string;
  readonly many?: string;
  /** Used for every number whose own form is missing. */
  readonly other: string;
}

/** A text, with `{name}` where a value goes. */
export type Text = string | PluralText;

/** The values of the placeholders of a text. */
export type TextValues = Readonly<Record<string, string | number>>;

/** Writes one of the texts of a language. */
export type Translate<Key extends string = string> = (key: Key, values?: TextValues) => string;

/**
 * Get the function that writes the texts of a language.
 *
 * @param texts The texts.
 * @param locale Their locale, whose rules choose the form of a plural.
 * @returns A function that fills the placeholders of a text. One without a value stays visible.
 */
export function translator<Key extends string>(
  texts: Readonly<Record<Key, Text>>,
  locale: string,
): Translate<Key> {
  const plurals = new Intl.PluralRules(locale);
  return (key, values = {}) => {
    const text = texts[key];
    const words =
      typeof text === "string"
        ? text
        : (text[plurals.select(Number(values[text.by]))] ?? text.other);
    return words.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
      String(values[name] ?? placeholder),
    );
  };
}

/** @param locale A locale, such as `fr-BE`. @returns Its language, `fr`. */
export function languageOf(locale: string): string {
  return locale.split("-")[0]!.toLowerCase();
}

/** The languages written from right to left; not every browser can tell. */
const RIGHT_TO_LEFT = new Set(["ar", "dv", "fa", "he", "ps", "ur", "yi"]);

/** @param locale A locale. @returns The value of the `dir` attribute of a page in this locale. */
export function directionOf(locale: string): "ltr" | "rtl" {
  return RIGHT_TO_LEFT.has(languageOf(locale)) ? "rtl" : "ltr";
}
