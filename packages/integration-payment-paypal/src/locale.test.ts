import { expect, it } from "vitest";
import { paypalLocale } from "./locale.js";

it("gives each language its own country, unless the store names one", () => {
  expect(["en", "fr", "es", "de", "fr-BE"].map(paypalLocale)).toEqual([
    "en_US",
    "fr_FR",
    "es_ES",
    "de_DE",
    "fr_BE",
  ]);
});
