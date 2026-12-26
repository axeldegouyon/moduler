import { SETTINGS } from "./settings.js";

/** The pages that the law or the store needs. One page answers to each role. */
export const PAGE_ROLES = [
  "terms",
  "privacy",
  "shipping",
  "returns",
  "legal-notice",
  "contact",
  "cookies",
] as const;
export type PageRole = (typeof PAGE_ROLES)[number];

/** Where the articles of the blog live: `/blog`, then `/blog/<path>`. */
export const BLOG_PATH = "blog";

/** The first words of the addresses that the store itself uses. */
const RESERVED = new Set([
  "a",
  "account",
  "affiliates",
  "api",
  "bundles",
  "cart",
  "categories",
  "checkout",
  "images",
  "order-confirmed",
  "order-status",
  "privacy-request",
  "products",
  "r",
  "review",
  "static",
  "subscription",
  "withdrawal",
  BLOG_PATH,
]);
const MAX_PATH = 80;
/** Letters that do not split into a plain letter and its accent. */
const LETTERS: Readonly<Record<string, string>> = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  ł: "l",
  đ: "d",
  ð: "d",
  þ: "th",
  ı: "i",
};

/**
 * Turn a title into the last part of an address.
 *
 * @param title A title, for example `Où est ma commande ?`.
 * @returns It in plain letters, for example `ou-est-ma-commande`; empty when it has none.
 */
export function pathFromTitle(title: string): string {
  const path = title
    .toLowerCase()
    .replace(/[ßæœøłđðþı]/g, (letter) => LETTERS[letter]!)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/['’]/g, "-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (path.length <= MAX_PATH) return path;
  // Cut between two words, when there are two.
  return path
    .slice(0, MAX_PATH + 1)
    .replace(/-[^-]*$/, "")
    .slice(0, MAX_PATH);
}

/**
 * Tell whether a page may live at an address of its own.
 *
 * @param path The address without its language, for example `our-story`.
 * @returns True for one word or several joined by hyphens that the store does not use itself.
 */
export function isPagePath(path: string): boolean {
  return path.length <= MAX_PATH && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(path) && !RESERVED.has(path);
}

/** The settings that a page may show: what the store promises, and who it is. */
const SECTIONS = new Set([
  "identity",
  "returns",
  "links",
  "affiliates",
  "lifecycle",
  "subscriptions",
  "consent",
  "retention",
]);

/** What a page also shows, although it is not a setting: how long a session lasts. */
const SESSIONS = ["security.customerSessionDays", "security.affiliateSessionDays"];

/** The settings a page may show, by their path: those that are one text or one number. */
export const PAGE_SETTINGS: ReadonlySet<string> = new Set([
  ...SETTINGS.filter(
    ({ key, type }) => SECTIONS.has(key.split(".")[0]!) && ["text", "number"].includes(type),
  ).map(({ key }) => key),
  ...SESSIONS,
]);

/** A setting in the text of a page: `{{returns.windowDays}}`. */
const SETTING_MARK = /\{\{\s*([\w.]+)\s*\}\}/g;
/** A picture of the media library in the text of a page: `media:media_01…`. */
const MEDIA_MARK = /\(media:([A-Za-z0-9_-]{1,64})/g;

/**
 * Write the settings that a text names.
 *
 * @param text The text of a page.
 * @param valueOf Writes a setting, from its path.
 * @returns The text with the values.
 */
export function fillPageSettings(text: string, valueOf: (key: string) => string): string {
  return text.replace(SETTING_MARK, (_mark, key: string) => valueOf(key));
}

/** @param text The text of a page. @returns The settings it names that a page may not show. */
export function unknownPageSettings(text: string): string[] {
  const keys = [...text.matchAll(SETTING_MARK)].map((match) => match[1]!);
  return [...new Set(keys)].filter((key) => !PAGE_SETTINGS.has(key));
}

/** @param text The text of a page. @returns The ids of the pictures it shows. */
export function mediaInPage(text: string): string[] {
  return [...new Set([...text.matchAll(MEDIA_MARK)].map((match) => match[1]!))];
}
