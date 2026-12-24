import { CsvError, parseCsv, toCsv } from "../csv";

describe("toCsv", () => {
  it("quotes separators and neutralizes formulas", () => {
    const rows = [
      { name: '=HYPERLINK("x")', amount: -5 },
      { name: "a,b", amount: null },
    ];
    expect(toCsv(["name", "amount"], rows)).toBe(
      'name,amount\r\n"\'=HYPERLINK(""x"")",-5\r\n"a,b",',
    );
  });
});

describe("parseCsv", () => {
  it("reads quoted values, line breaks and a byte order mark", () => {
    expect(parseCsv('\uFEFFday,note\r\n2026-01-05,"a, ""b""\nc"\r\n', ["day"])).toEqual([
      { day: "2026-01-05", note: 'a, "b"\nc' },
    ]);
  });

  it("names the missing columns and the wrong row", () => {
    expect(() => parseCsv("day\n2026-01-05", ["day", "amount"])).toThrow("Missing columns: amount");
    expect(() => parseCsv("a,b\n1,2\n3", ["a"])).toThrow("Row 3");
    expect(() => parseCsv('a\n"open', ["a"])).toThrow(CsvError);
  });
});
