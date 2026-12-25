import { translator } from "@modulerjs/languages";
import { type AdminTextKey, adminTextsFor } from "@modulerjs/languages/admin";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

/**
 * Get the texts of Moduler in the language the operator chose in the admin, and the functions
 * that write values in it.
 *
 * @returns The functions.
 */
export function useText() {
  const { i18n } = useTranslation();
  return useMemo(() => textsIn(i18n.language), [i18n.language]);
}

/** @param language A language of Medusa's admin, such as `fr` or `ptBR`. @returns Its functions. */
export function textsIn(language: string) {
  const locale = language.replace(/^([a-z]{2})([A-Z]{2})$/, "$1-$2");
  const texts = adminTextsFor(locale);
  const t = translator<AdminTextKey>(texts, locale);
  return {
    t,

    /** @param code A code such as `IN_MANUAL_QUEUE`. @returns Its text; its own words without one. */
    words(code: string): string {
      const key = `code.${code}` as AdminTextKey;
      if (key in texts) return t(key);
      const text = code.replaceAll("_", " ").toLowerCase();
      return text.charAt(0).toUpperCase() + text.slice(1);
    },

    /** @param amount An amount. @param currency Its currency. @returns It as the operator reads it. */
    money(amount: number | string | null, currency: string): string {
      if (amount === null) return "–";
      return new Intl.NumberFormat(locale, { style: "currency", currency }).format(Number(amount));
    },

    /** @param value An ISO date, or nothing. @returns The day and time as the operator reads them. */
    dateTime(value: string | null | undefined): string {
      if (!value) return "–";
      return new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
    },
  };
}
