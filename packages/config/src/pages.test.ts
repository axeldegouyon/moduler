import { describe, expect, it } from "vitest";
import {
  fillPageSettings,
  isPagePath,
  mediaInPage,
  pathFromTitle,
  unknownPageSettings,
} from "./pages.js";

describe("pathFromTitle", () => {
  it.each([
    ["Où est ma commande ?", "ou-est-ma-commande"],
    ["Größe & Maße", "grosse-masse"],
    ["  L’été à la mer!  ", "l-ete-a-la-mer"],
    ["10 idées (2026)", "10-idees-2026"],
    ["茶碗", ""],
  ])("writes %s in plain letters", (title, path) => {
    expect(pathFromTitle(title)).toBe(path);
  });

  it("cuts a long title between two words", () => {
    const path = pathFromTitle("a very long title ".repeat(10));
    expect(path.length).toBeLessThanOrEqual(80);
    expect(path).toMatch(/(long|title|very|a)$/);
    expect(pathFromTitle("x".repeat(200))).toHaveLength(80);
  });
});

describe("isPagePath", () => {
  it("refuses the store's own addresses and what is not a plain path", () => {
    expect(isPagePath("our-story")).toBe(true);
    for (const path of ["", "blog", "cart", "products", "../x", "a b", "A", "-a", "a/b", "a--b"]) {
      expect(isPagePath(path)).toBe(false);
    }
  });
});

describe("what a page shows", () => {
  it("fills in the settings it may show and names the others", () => {
    const text = "You have {{ returns.windowDays }} days, {{economics.marginFloorPercent}}.";
    expect(fillPageSettings(text, (key) => `<${key}>`)).toBe(
      "You have <returns.windowDays> days, <economics.marginFloorPercent>.",
    );
    expect(unknownPageSettings(text)).toEqual(["economics.marginFloorPercent"]);
  });

  it("lists each picture once", () => {
    expect(mediaInPage("![a](media:m_1) ![b](media:m_2 'x') ![](media:m_1) media:m_3")).toEqual([
      "m_1",
      "m_2",
    ]);
  });
});
