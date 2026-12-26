import { createMessages, translator } from "@modulerjs/storefront-kit";
import { type StoreMessages, storeMessages } from "@store/settings/messages";

/** Writes a text of the kit, of the theme or of the store. */
export type StoreText = (
  key: Extract<keyof StoreMessages, string>,
  values?: Record<string, string | number>,
) => string;

/**
 * Get every text of a locale: the kit's, then the store's.
 *
 * @param locale The locale.
 * @returns The texts, and the function that writes one.
 */
export function textsOf(locale: string) {
  const messages = createMessages(locale, storeMessages(locale));
  return { messages, t: translator(messages, locale) as StoreText };
}
