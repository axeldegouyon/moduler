import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Modules } from "@medusajs/framework/utils";
import catalog from "../app/catalog.json";
import { adminHeaders, APP, eventually, getRuntime, seedStore, Shopper, TEST_ENV } from "./helpers";

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: TEST_ENV,
  testSuite: ({ api, getContainer }) => {
    const year = new Date().getFullYear();
    let shopper: Shopper;
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      shopper = new Shopper(api, publishableKey);
    });
    afterEach(() => jest.restoreAllMocks());

    const buy = async (options?: object, quantity = 2) => {
      const order = await shopper.buy([{ sku: "MUG", quantity }], { locale: "fr", ...options });
      await (await getRuntime(getContainer())).lifecycle.captureAndRoute(order.id);
      return order;
    };
    /** The files sent by email, by template. */
    const watchEmails = () => {
      const service = getContainer().resolve(Modules.NOTIFICATION);
      const spy = jest.spyOn(service, "createNotifications");
      return (template: string) =>
        spy.mock.calls
          .flatMap(
            ([input]) => input as { template: string; attachments?: { filename: string }[] }[],
          )
          .filter((email) => email.template === template)
          .flatMap(({ attachments = [] }) => attachments.map(({ filename }) => filename));
    };
    const deliver = async () => (await getRuntime(getContainer())).dispatcher.dispatchPending();

    it("sends the invoice with the confirmation and a credit note with the refund", async () => {
      const filesOf = watchEmails();
      const order = await buy();
      await deliver();
      expect(filesOf("order_placed")).toEqual([`${year}-000001.pdf`]);

      const { orders, invoices } = await getRuntime(getContainer());
      const [invoice] = await invoices.ofOrder(order.id);
      expect(Number(invoice!.total)).toBe(order.total);
      expect(invoice).toMatchObject({ type: "INVOICE", country_code: "fr", currency_code: "eur" });
      expect(invoice!.vat_lines).toMatchObject([{ rate: 20 }]);
      expect(invoice!.content).toMatchObject({
        orderNumber: order.display_id,
        items: [{ quantity: 2, rate: 20 }, { isShipping: true }],
      });

      const { config } = await adminHeaders(getContainer(), true, "SUPPORT");
      const [payment] = (await orders.read(order.id))!.payments;
      const refund = await api.post(`/admin/payments/${payment!.id}/refund`, { amount: 5 }, config);
      expect(refund.status).toBe(200);
      await eventually(async () => {
        await deliver();
        return filesOf("order_refunded").length > 0;
      });
      expect(filesOf("order_refunded")).toEqual([`CN-${year}-000001.pdf`]);
      const [, note] = await invoices.ofOrder(order.id);
      expect(Number(note!.total)).toBe(5);
    });

    it("cannot change or lose an issued invoice", async () => {
      const order = await buy();
      const { invoices, invoiceStore } = await getRuntime(getContainer());
      const [invoice] = await invoices.settle(order.id);
      await expect(
        invoiceStore.updateInvoices({ id: invoice!.id, total: 1 } as never),
      ).rejects.toThrow("cannot be changed");
      await expect(
        invoiceStore.updateInvoiceVatLines({ id: invoice!.vat_lines[0]!.id, rate: 0 } as never),
      ).rejects.toThrow("cannot be changed");
      await expect(invoiceStore.softDeleteInvoices([invoice!.id])).rejects.toThrow();
    });

    it("credits what is left of a cancelled order, and issues what was missed", async () => {
      const container = getContainer();
      const { invoices, orders } = await getRuntime(container);
      const paid = await buy({}, 1);
      const unpaid = await shopper.buy([{ sku: "BOWL", quantity: 1 }]);
      const { config } = await adminHeaders(container);
      await eventually(async () => (await orders.read(unpaid.id))!.payments.length > 0);
      expect((await api.post(`/admin/orders/${unpaid.id}/cancel`, {}, config)).status).toBe(200);
      // The job leaves the last minutes to the emails.
      await invoices.catchUp(new Date(Date.now() + 600_000));
      await invoices.catchUp(new Date(Date.now() + 600_000));
      expect(await invoices.ofOrder(paid.id)).toHaveLength(1);
      const documents = await invoices.ofOrder(unpaid.id);
      expect(documents.map(({ type }) => type)).toContain("CREDIT_NOTE");
      const balance = documents.reduce(
        (sum, { type, total }) => sum + (type === "INVOICE" ? 1 : -1) * Number(total),
        0,
      );
      expect(balance).toBeCloseTo(0, 6);
    });

    it("gives a document only to the customer who has the link of its order", async () => {
      const order = await buy();
      const other = await buy({ email: "other@example.com" });
      const { invoices, links } = await getRuntime(getContainer());
      const [invoice] = await invoices.settle(order.id);
      await invoices.settle(other.id);
      const token = links.sign("order-status", order.id, 1);
      const status = await shopper.post("/store/moduler/order-status", { token });
      expect(status.data.order.documents).toMatchObject([{ number: invoice!.number }]);
      const looked = await shopper.post("/store/moduler/order-status", {
        order_number: order.display_id,
        email: "shopper@example.com",
      });
      expect(looked.data.order.documents).toBeUndefined();

      const read = (body: object) => shopper.post("/store/moduler/order-status/documents", body);
      const { data } = await read({ token, number: invoice!.number });
      expect(Buffer.from(data.document.content, "base64").subarray(0, 5).toString()).toBe("%PDF-");
      const others = links.sign("order-status", other.id, 1);
      expect((await read({ token: others, number: invoice!.number })).status).toBe(404);
      const withdrawal = links.sign("withdrawal", order.id, 1);
      expect((await read({ token: withdrawal, number: invoice!.number })).status).toBe(404);
    });

    it("lists, downloads and corrects invoices, and exports the VAT per country", async () => {
      const container = getContainer();
      const { invoices } = await getRuntime(container);
      const french = await buy();
      const belgian = await buy({ country: "be" });
      await invoices.settle(french.id);
      await invoices.settle(belgian.id);
      const manager = (await adminHeaders(container, true, "MANAGER")).config;
      const support = (await adminHeaders(container, true, "SUPPORT")).config;

      const correction = { order_id: french.id, amount: 2, comment: "Agreed", key: "form_1" };
      const post = (body: object, config = manager) =>
        api.post("/admin/moduler/invoices", body, config);
      expect((await post(correction, support)).status).toBe(403);
      expect((await post(correction)).status).toBe(201);
      expect((await post(correction)).status).toBe(201);
      expect((await post({ ...correction, amount: 9999, key: "form_2" })).status).toBe(400);
      expect((await post({ ...correction, amount: -1, key: "form_3" })).status).toBe(400);

      const { data } = await api.get("/admin/moduler/invoices", manager);
      expect(data.count).toBe(3);
      const found = await api.get(`/admin/moduler/invoices?order_id=${french.id}`, support);
      expect(found.data.invoices).toHaveLength(2);
      const file = await api.get(`/admin/moduler/invoices/${found.data.invoices[0].id}`, support);
      expect(file.headers["content-type"]).toBe("application/pdf");

      const period = `from=${year}-01-01&to=${year}-12-31`;
      expect((await api.get(`/admin/moduler/vat?${period}`, support)).status).toBe(403);
      const { totals } = (await api.get(`/admin/moduler/vat?${period}`, manager)).data;
      expect(totals.map((row: Record<string, unknown>) => [row.country_code, row.rate])).toEqual([
        ["be", 21],
        ["fr", 20],
      ]);
      expect(totals[1].net + totals[1].vat).toBeCloseTo(french.total - 2, 2);
      const csv = await api.get(`/admin/moduler/vat?${period}&format=csv`, manager);
      expect(csv.data.split("\r\n")).toHaveLength(3);
      expect(
        (await api.get("/admin/moduler/vat?from=2026-02-01&to=2026-01-01", manager)).status,
      ).toBe(400);
    });
  },
});
