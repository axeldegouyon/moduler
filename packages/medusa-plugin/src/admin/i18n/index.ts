import { ADMIN_TEXTS } from "@modulerjs/languages/admin";

/**
 * The labels of the menu, which Medusa writes itself. The pages read their texts with
 * `useText`.
 */
export default Object.fromEntries(
  Object.entries(ADMIN_TEXTS).map(([language, texts]) => [
    language,
    {
      moduler: Object.fromEntries(Object.entries(texts).filter(([key]) => key.startsWith("menu."))),
    },
  ]),
);
