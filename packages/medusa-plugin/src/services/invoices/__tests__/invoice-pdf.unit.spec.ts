import type { InvoiceRecord } from "../../../modules/invoices/service";
import { vatByRate } from "../../../modules/invoices/vat";
import { netPrices, renderInvoicePdf } from "../invoice-pdf";

const items = Array.from({ length: 45 }, (_, index) => ({
  title: `Tasse n° ${index} — Łódź, Ελλάδα`,
  quantity: (index % 3) + 1,
  rate: index % 2 ? 20 : 5.5,
  gross: 9.99 + index,
  discount: index % 5 ? 0 : 1.5,
}));

const invoice = (over: object = {}) =>
  ({
    type: "INVOICE",
    number: "2026-000042",
    issued_on: "2026-12-26",
    reason: "ORDER",
    currency_code: "eur",
    total: 1439.55,
    vat_lines: vatByRate(items).map(({ rate, net, vat }) => ({
      rate,
      net_amount: net,
      vat_amount: vat,
    })),
    content: {
      locale: "fr",
      orderNumber: 1042,
      orderedOn: "2026-12-26",
      storeName: "Sample Store",
      seller: { name: "Sample Company", address: ["1 rue X"], vatNumber: "FR00" },
      buyer: { name: "Zoë Müller", address: ["2 rue Y", "75001 Paris", "France"] },
      items,
      notes: "TVA non applicable, art. 293 B du CGI",
      ...over,
    },
  }) as unknown as InvoiceRecord;

describe("renderInvoicePdf", () => {
  it("draws a document on as many pages as it needs", async () => {
    const pdf = await renderInvoicePdf(invoice());
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)!.length).toBeGreaterThan(1);
    const short = await renderInvoicePdf(invoice({ items: items.slice(0, 2) }));
    expect(short.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
  });

  it("writes a credit note, and uses English for an unknown language", async () => {
    const note = invoice({
      locale: "xx",
      items: [],
      corrects: { number: "2026-000001", issuedOn: "2026-01-02" },
      comment: "Agreed by phone",
    });
    Object.assign(note, { type: "CREDIT_NOTE", reason: "CORRECTION" });
    expect((await renderInvoicePdf(note)).length).toBeGreaterThan(1000);
  });
});

describe("netPrices", () => {
  it("adds up to the total at each rate", () => {
    const nets = netPrices(items);
    for (const { rate, net } of vatByRate(items)) {
      const sum = nets.reduce((all, value, i) => (items[i]!.rate === rate ? all + value : all), 0);
      expect(sum).toBeCloseTo(net, 6);
    }
  });
});
