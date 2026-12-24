import { missingSafetyFields } from "../safety-info";

const complete = {
  manufacturer_name: "Maker",
  manufacturer_address: "1 Sample Street",
  manufacturer_country: "fr",
  product_identifier: "LOT-1",
  warnings: { fr: "Attention", en: "Warning" },
};

describe("missingSafetyFields", () => {
  it("accepts complete information", () => {
    expect(missingSafetyFields(complete, ["fr", "en"])).toEqual([]);
  });

  it("lists every field when there is nothing", () => {
    expect(missingSafetyFields(null, ["fr"])).toEqual([
      "manufacturer_name",
      "manufacturer_address",
      "manufacturer_country",
      "product_identifier",
      "warnings.fr",
    ]);
  });

  it("requires a responsible person only when the maker is outside the EU", () => {
    expect(missingSafetyFields({ ...complete, manufacturer_country: "CN" }, ["fr"])).toEqual([
      "responsible_person_name",
      "responsible_person_address",
    ]);
  });

  it("treats blank text and an untranslated warning as missing", () => {
    const info = { ...complete, manufacturer_name: "  " };
    expect(missingSafetyFields(info, ["fr", "de"])).toEqual(["manufacturer_name", "warnings.de"]);
  });
});
