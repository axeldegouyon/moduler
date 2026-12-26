import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { INVOICES_MODULE } from "..";
import * as models from "../models";
import type InvoicesModuleService from "../service";
import { dayIn } from "../service";

jest.setTimeout(60_000);

moduleIntegrationTestRunner<InvoicesModuleService>({
  moduleName: INVOICES_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    const zone = "Europe/Paris";
    const year = new Date().getFullYear();
    const input = (orderId: string, over: { country?: string; rate?: number } = {}) => ({
      orderId,
      currencyCode: "eur",
      countryCode: over.country ?? "fr",
      content: {
        locale: "fr",
        orderNumber: 1,
        orderedOn: "2026-01-01",
        storeName: "Store",
        seller: { name: "Company", address: ["1 street"] },
        buyer: { name: "Buyer", address: ["2 street"] },
        items: [{ title: "Mug", quantity: 1, rate: over.rate ?? 20, gross: 120, discount: 0 }],
      },
    });
    const sequences = async (type: "INVOICE" | "CREDIT_NOTE") =>
      (await service.listInvoices({ type }, { order: { sequence: "ASC" } })).map(
        ({ sequence }) => sequence,
      );

    it("numbers invoices that are issued together, without a gap or a repeat", async () => {
      const issued = await Promise.all(
        Array.from({ length: 12 }, (_, index) =>
          // Each order asks twice, as an email and the catch-up job may.
          service.issueInvoice(input(`order_${index % 6}`), zone),
        ),
      );
      expect(new Set(issued.map(({ number }) => number)).size).toBe(6);
      expect(await sequences("INVOICE")).toEqual([1, 2, 3, 4, 5, 6]);
      expect(issued[0]!.number).toMatch(new RegExp(`^${year}-00000[1-6]$`));
    });

    it("gives the number of a document that failed to the next one", async () => {
      await service.issueInvoice(input("order_1"), zone);
      const broken = input("order_2");
      broken.currencyCode = null as never;
      await expect(service.issueInvoice(broken, zone)).rejects.toThrow();
      await service.issueInvoice(input("order_3"), zone);
      expect(await sequences("INVOICE")).toEqual([1, 2]);
    });

    it("starts again every year, and never goes back in time", async () => {
      await service.createInvoiceSeries({ type: "INVOICE", year: year - 1, last_sequence: 41 });
      const first = await service.issueInvoice(input("order_1"), zone);
      expect(first).toMatchObject({ year, sequence: 1 });
      // A clock that is behind, or a zone that changed, does not date an invoice before the last.
      const behind = await service.issueInvoice(input("order_2"), "Pacific/Pago_Pago");
      expect(behind.issued_on >= first.issued_on).toBe(true);
    });

    it("credits each refund once, in its own series, and never more than the invoice", async () => {
      await service.issueInvoice(input("order_1"), zone);
      const credit = (
        source: string,
        amount?: number,
        reason: "REFUND" | "CORRECTION" = "REFUND",
      ) => service.issueCreditNote({ orderId: "order_1", source, reason, amount }, zone);
      const [a, b] = await Promise.all([credit("refund:1", 20), credit("refund:1", 20)]);
      expect(a!.number).toBe(`CN-${year}-000001`);
      expect(b!.id).toBe(a!.id);
      await expect(credit("correction:1", 100.01, "CORRECTION")).rejects.toThrow("Only 100 EUR");
      const rest = await credit("refund:2", 500);
      expect(Number(rest!.total)).toBe(100);
      expect(rest!.content).toMatchObject({ corrects: { number: `${year}-000001` } });
      expect(await credit("refund:3", 5)).toBeNull();
      expect(
        await service.issueCreditNote(
          { orderId: "none", source: "refund:4", reason: "REFUND" },
          zone,
        ),
      ).toBeNull();
      expect(await sequences("CREDIT_NOTE")).toEqual([1, 2]);
    });

    it("adds the VAT up per country and rate, less the credit notes", async () => {
      await service.issueInvoice(input("order_1"), zone);
      await service.issueInvoice(input("order_2"), zone);
      await service.issueInvoice(input("order_3", { country: "de", rate: 19 }), zone);
      await service.issueCreditNote(
        { orderId: "order_2", source: "refund:1", reason: "REFUND", amount: 60 },
        zone,
      );
      const today = dayIn(zone, new Date());
      expect(await service.vatTotals(today, today)).toEqual([
        {
          country_code: "de",
          currency_code: "eur",
          rate: 19,
          invoiced_net: 100.84,
          invoiced_vat: 19.16,
          credited_net: 0,
          credited_vat: 0,
        },
        {
          country_code: "fr",
          currency_code: "eur",
          rate: 20,
          invoiced_net: 200,
          invoiced_vat: 40,
          credited_net: 50,
          credited_vat: 10,
        },
      ]);
      expect(await service.vatTotals("2000-01-01", "2000-12-31")).toEqual([]);
    });
  },
});
