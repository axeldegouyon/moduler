import { remainingVat, splitVat, spreadCredit, type VatAmounts, vatByRate } from "../vat";

const sum = (lines: VatAmounts[]) =>
  Math.round(lines.reduce((total, { net, vat }) => total + net + vat, 0) * 100) / 100;

describe("the VAT of an invoice", () => {
  it("splits an amount without losing a cent", () => {
    expect(splitVat(120, 20)).toEqual({ rate: 20, net: 100, vat: 20 });
    expect(splitVat(9.99, 20)).toEqual({ rate: 20, net: 8.32, vat: 1.67 });
    expect(splitVat(50, 0)).toEqual({ rate: 0, net: 50, vat: 0 });
  });

  it("rounds once per rate, not once per item", () => {
    const lines = Array.from({ length: 3 }, () => ({ rate: 20, gross: 0.1 }));
    expect(vatByRate([...lines, { rate: 5.5, gross: 10.55 }])).toEqual([
      { rate: 5.5, net: 10, vat: 0.55 },
      { rate: 20, net: 0.25, vat: 0.05 },
    ]);
  });

  it("gives everything back after any series of refunds", () => {
    const invoiced = vatByRate([
      { rate: 20, gross: 33.33 },
      { rate: 5.5, gross: 19.99 },
      { rate: 0, gross: 7.01 },
    ]);
    const credited: VatAmounts[] = [];
    for (const amount of [0.01, 10, 17.77, 0.02, 999]) {
      const credit = spreadCredit(amount, remainingVat(invoiced, credited));
      expect(credit.every(({ net, vat }) => net >= 0 && vat >= 0)).toBe(true);
      credited.push(...credit);
    }
    expect(sum(credited)).toBe(60.33);
    expect(remainingVat(invoiced, credited).every(({ net, vat }) => !net && !vat)).toBe(true);
    expect(spreadCredit(5, remainingVat(invoiced, credited))).toEqual([]);
  });

  it("credits the exact amount of a refund", () => {
    const invoiced = vatByRate([
      { rate: 20, gross: 80 },
      { rate: 10, gross: 40 },
    ]);
    const credit = spreadCredit(10, invoiced);
    expect(sum(credit)).toBe(10);
    expect(credit.map((line) => sum([line]))).toEqual([3.33, 6.67]);
  });
});
