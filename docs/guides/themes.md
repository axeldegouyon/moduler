# Themes

A theme is the design of a store, all in code: header, navigation, footer, colours, fonts, logo, and the layout of each kind of page. Nothing of it is set in the admin.

`@modulerjs/theme` holds example themes. A new store uses `default`.

## Change the default theme

`apps/storefront/src/theme.css` imports the styles. Change a colour, a font or a space there, after the imports:

```css
:root {
  --color-accent: #1d5a49;
}
```

The checkout takes the same values. Keep text at a contrast of 4.5:1 or more; `npm run e2e` measures it.

## Make your own

1. Copy a theme of `packages/theme/` in your storefront, for example to `src/my-theme/`.
2. In `src/lib/theme.ts`, import it in place of `@modulerjs/theme/default`.
3. In `src/theme.css`, import its stylesheet.

The copy is yours: an update of Moduler does not change it. The page files of the store stay as they are, because they only load the data and give it to the theme.

To change one part only, keep the rest of the example:

```tsx
import base from "@modulerjs/theme/default";
import { MyHome } from "./home";

export const theme = { ...base, Home: MyHome };
```

## What a theme provides

`defineTheme`, from `@modulerjs/storefront-kit/theme`, checks it: the compiler names what is missing.

| Part | What it is |
|---|---|
| `color` | The colour of the browser around the pages, on phones |
| `Logo` | Also shown above the checkout |
| `Layout` | Header, navigation and footer around a page |
| `Home` | The home page |
| `Blog` | The list of the articles |
| `Content` | A legal page, an article or any other page |
| `Landing` | The page of a bundle for emails and advertising, without navigation |
| `AfterPurchase` | What follows the thanks after an order |
| `productLayout(product)` | Returns the layout of this product, for example from its category |
| `categoryLayout(category)` | Returns the layout of this category |

Its stylesheet gives a value to every variable of `THEME_TOKENS`: colours, fonts, sizes, spaces, radius and widths. The components of the kit and the checkout are drawn with them.

## What a theme receives

Every part receives `context`:

| Field | Content |
|---|---|
| `locale` | The language of the page |
| `t(key)` | Writes a text of the kit, or one that the theme asks the store for |
| `config` | The store and its settings. It stays on the server: never give it to a client component |
| `categories` | Every category, with its parent |
| `pages` | Every page of this language, without its content |
| `paymentMethods` | The names of the payment methods |
| `href(path)` | The address of a page in the language of the visitor |

Then what its page needs: `product`, `reviews`, `related`, `bundle` and `parts` for a product; `category`, `products`, `page` and `pageCount` for a category; `articles` for the home page and the blog; `page`, `suggestions`, `products` and `children`, the text, for a content page. The types in `@modulerjs/storefront-kit/theme` describe each field.

A theme that has texts of its own lists their names as a type, such as `DefaultThemeText`. The store writes them in `store/messages/`, in each language.

## What a theme must keep

- The checkout and its layout belong to Moduler. A theme gives them its logo and its variables, nothing else.
- The links that the law asks for in every page: legal pages, withdrawal, personal data, privacy choices. The default footer shows them.
- `BuyArea` and the other components of the kit hold the rules on prices, stock and consent. Arrange them, but do not rewrite them.

## Updates

A new version of Moduler can give a theme more. It never removes or renames a part, a field or a variable without a new major version, so a theme keeps working.

## Add an example to the package

1. Create `packages/theme/<name>/`, with `index.ts` and `theme.css`.
2. Add both to `exports` in `packages/theme/package.json`, and to `typedocOptions`.
3. Add its name to the list of `testing/themes.test.tsx`. The same tests run on every theme: they check that each part can be drawn, the variables, and the links that the law asks for.
