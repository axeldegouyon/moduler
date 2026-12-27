import type { ThemeContent } from "@modulerjs/config/theme";
import { de } from "./de.ts";
import { en } from "./en.ts";
import { es } from "./es.ts";
import { fr } from "./fr.ts";

/** The names of the texts that Linen asks the store for. */
export type LinenText = keyof typeof en;

/**
 * What Linen asks the store for: its texts and its pictures. The store writes its own in the
 * admin, under Moduler, Shop texts. Until then, the shop shows these.
 */
export default {
  texts: { en, fr, es, de },
  pictures: ["home.hero"],
} satisfies ThemeContent;
