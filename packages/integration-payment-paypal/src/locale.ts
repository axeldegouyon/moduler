/**
 * Write a language the way PayPal does. Its script knows each language in its own country, so
 * a German page of a French market must ask for `de_DE`, not for `de_FR`.
 *
 * @param locale A language of the store, such as `de` or `fr-BE`.
 * @returns PayPal's code, such as `de_DE` or `fr_BE`.
 */
export function paypalLocale(locale: string): string {
  const { language, region } = new Intl.Locale(locale).maximize();
  return `${language}_${region}`;
}
