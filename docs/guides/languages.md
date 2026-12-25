# Languages

English, French, Spanish and German are ready. Turn on only the languages in which you can answer customers.

## Choose the languages of a store

In `store/store.config.ts`, or with `STORE_LOCALES`:

```ts
locales: ["en", "fr", "es", "de"],
defaultLocale: "en",
```

- A visitor starts in the language of their browser, or in the default one. The language they choose at the bottom of a page is kept for a year, in the cookie `moduler_locale`.
- An order keeps its language: its emails use it.
- The admin follows the language each operator chooses in their profile. Alerts to operators use the store's default language.

## Where each text is

| Text | Where | Change it |
|---|---|---|
| Interface: cart, checkout, account, consent | `@modulerjs/languages/interface` | `createMessages(locale, { … })` in `apps/storefront/src/lib/texts.ts` |
| Emails sent by SMTP | `@modulerjs/languages/emails` | See the [emails guide](emails.md#smtp) |
| Moduler's pages in the admin | `@modulerjs/languages/admin` | In Moduler |
| Home page, menus, product page | `store/messages/<language>.ts` | In the store |
| Pages, guides and legal texts | `store/content/<language>/*.mdx` | In the store |
| Products, categories and options | The database | In the catalog file or the admin |

A text without a translation shows in English for the interface, and in the store's default language for products.

## Add a language to a store

For a language Moduler does not have, such as Italian:

1. Copy `store/content/en/` to `store/content/it/` and `store/messages/en.ts` to `store/messages/it.ts`, translate them, and add the new messages to `store/messages/index.ts`.
2. Translate the interface and the emails in the store as the table says, or add the language to Moduler.
3. In your catalog file, add `it` to the `translations` of each product and category, and to `words`.
4. Add `it` to `locales`.
5. Run `npm test` and `npm run build`, which name the missing texts and pages, then `npm run configure` and import the catalog again.

Have the legal pages checked for each country: those of the starter are samples.

## Add a language to Moduler

1. Copy `packages/languages/src/languages/en/` to a folder named after the language, and translate its three files.
2. Add it to the lists of `interface.ts`, `emails.ts` and `admin.ts` in `packages/languages/src/`.
3. Run `npm test -w @modulerjs/languages`: it compares the keys, the values between braces and the plural forms with those the language needs.
4. Have a native speaker read it in a running store.

**Plurals.** A text that changes with a number gives one form per case of the language, as [Unicode names them](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html):

```ts
"cart.count": { by: "count", one: "{count} item", other: "{count} items" },
```

The emails have no plural forms: write sentences that work with any number.

**Legal words.** The law gives the words of some buttons, such as those to order and to withdraw. Take them from the official text in that language, not from a translation.

**Right to left.** The page takes its direction from its language, and the theme uses sides that turn with it (`margin-inline-start`, never `margin-left`).

**Fonts.** The theme uses the fonts of the visitor's device, which cover every script. If you add your own in `tokens.css`, keep the others after it.
