import { createHmac } from "node:crypto";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Modules } from "@medusajs/framework/utils";
import catalog from "../app/catalog.json";
import { adminHeaders, APP, getRuntime, seedStore, Shopper, TEST_ENV } from "./helpers";

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: TEST_ENV,
  testSuite: ({ api, getContainer }) => {
    const anyStatus = { validateStatus: () => true };
    const day = 86_400;
    const now = Math.floor(Date.now() / 1000);
    let shopper: Shopper;
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      shopper = new Shopper(api, publishableKey);
    });
    afterEach(() => jest.restoreAllMocks());

    /** Buy, pay with a reference of the provider, and credit an affiliate with the sale. */
    const buyWithCommission = async (data: Record<string, string>) => {
      const container = getContainer();
      const { lifecycle, orders, affiliates } = await getRuntime(container);
      const order = await shopper.buy([{ sku: "MUG", quantity: 2 }]);
      await lifecycle.captureAndRoute(order.id);
      const { payments, lines } = (await orders.read(order.id))!;
      const [payment] = payments;
      await container.resolve(Modules.PAYMENT).updatePayment({ id: payment!.id, data } as never);
      const affiliate = await affiliates.createAffiliates({
        display_name: "Partner",
        handle: `partner-${order.display_id}`,
        contact_email: "partner@example.com",
        commission_rate: 0.1,
      } as never);
      await affiliates.creditOrder({
        orderId: order.id,
        affiliateId: (affiliate as { id: string }).id,
        source: "LINK",
        orderEmail: "shopper@example.com",
        baseAmount: lines.reduce((sum, line) => sum + line.netTotal, 0),
        currencyCode: "eur",
      });
      await affiliates.scheduleApproval(order.id, new Date(Date.now() - 1000));
      return order;
    };
    const approve = async () =>
      (await getRuntime(getContainer())).affiliates.approveDueCommissions();
    const commission = async (orderId: string) => {
      const { affiliates } = await getRuntime(getContainer());
      const [entry] = await affiliates.listCommissionEntries({ order_id: orderId });
      return { status: entry!.status, held: entry!.is_held, amount: Number(entry!.amount) };
    };
    let sequence = 0;
    const stripe = (
      object: object,
      { created = now, secret = TEST_ENV.STRIPE_WEBHOOK_SECRET } = {},
    ) => {
      const body = JSON.stringify({
        id: `evt_${++sequence}`,
        type: "charge.dispute.updated",
        created,
        data: {
          object: {
            id: "dp_1",
            amount: 1000,
            currency: "eur",
            payment_intent: "pi_disputed",
            reason: "fraudulent",
            status: "needs_response",
            created: now - 60,
            evidence_details: { due_by: now + 2 * day },
            ...object,
          },
        },
      });
      const signature = createHmac("sha256", secret).update(`${now}.${body}`).digest("hex");
      return api.post("/hooks/payment/stripe_stripe", body, {
        headers: {
          "content-type": "application/json",
          "stripe-signature": `t=${now},v1=${signature}`,
        },
        ...anyStatus,
      });
    };
    const alertsSent = async (container = getContainer()) =>
      (
        await container
          .resolve(Modules.NOTIFICATION)
          .listNotifications({ template: "operator_alert" }, { order: { created_at: "ASC" } })
      ).map(({ data }) => `${data!.title}: ${data!.description}`);

    it("alerts with the deadline, holds the commission, then releases it", async () => {
      const order = await buyWithCommission({ id: "pi_disputed" });
      const { amount: full } = await commission(order.id);
      expect((await stripe({})).status).toBe(200);
      expect(await approve()).toBe(0);
      expect(await commission(order.id)).toEqual({ status: "PENDING", held: true, amount: full });
      const [opened] = await alertsSent();
      expect(opened).toContain(`Order ${order.display_id}`);
      expect(opened).toContain(new Date((now + 2 * day) * 1000).toISOString().slice(0, 10));

      const { config } = await adminHeaders(getContainer(), true, "MANAGER");
      const { data } = await api.get("/admin/moduler/disputes?open=true", config);
      expect(data.disputes).toMatchObject([
        { reference: "dp_1", order_number: order.display_id, amount: 10, status: "OPEN" },
      ]);
      await stripe({ status: "won" }, { created: now + 10 });
      // A message that was late does not open the dispute again.
      await stripe({ status: "needs_response" }, { created: now + 5 });
      expect(await approve()).toBe(1);
      expect(await commission(order.id)).toEqual({ status: "APPROVED", held: false, amount: full });
      expect(await alertsSent()).toHaveLength(2);
    });

    it("cancels the commission of a lost dispute, whatever is refunded later", async () => {
      const container = getContainer();
      const order = await buyWithCommission({ id: "pi_disputed" });
      const { changes, disputes, orders } = await getRuntime(container);
      const half = (await commission(order.id)).amount / 2;
      await stripe({});
      await stripe({ status: "lost", amount: Math.round(order.total * 50) }, { created: now + 10 });
      expect((await commission(order.id)).amount).toBeCloseTo(half, 1);
      await changes.onRefunded(order.id);
      expect((await commission(order.id)).amount).toBeCloseTo(half, 1);
      expect((await orders.read(order.id))!.payments[0]!.refunds).toEqual([]);

      await stripe({ id: "dp_2", amount: Math.round(order.total * 100), status: "lost" });
      expect((await commission(order.id)).status).toBe("VOIDED");
      await disputes.remind();
      expect((await alertsSent()).filter((text) => text.includes("deadline"))).toHaveLength(0);
    });

    it("reads PayPal's disputes, and reminds before the deadline", async () => {
      const container = getContainer();
      const order = await buyWithCommission({ capture_id: "CAPTURE-1" });
      const real = globalThis.fetch;
      let verdict = "FAILURE";
      jest.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
        if (!String(url).includes("paypal.com")) return real(url, init);
        return Response.json(
          String(url).endsWith("/v1/oauth2/token")
            ? { access_token: "token", expires_in: 3600 }
            : { verification_status: verdict },
        );
      });
      const send = () =>
        api.post(
          "/hooks/payment/paypal_paypal",
          {
            id: "WH-1",
            event_type: "CUSTOMER.DISPUTE.CREATED",
            create_time: new Date().toISOString(),
            resource: {
              dispute_id: "PP-D-1",
              create_time: new Date().toISOString(),
              reason: "MERCHANDISE_OR_SERVICE_NOT_RECEIVED",
              status: "OPEN",
              dispute_amount: { currency_code: "EUR", value: "10.00" },
              disputed_transactions: [{ seller_transaction_id: "CAPTURE-1" }],
              seller_response_due_date: new Date((now + day) * 1000).toISOString(),
            },
          },
          {
            headers: Object.fromEntries(
              [
                "auth-algo",
                "cert-url",
                "transmission-id",
                "transmission-sig",
                "transmission-time",
              ].map((name) => [`paypal-${name}`, "x"]),
            ),
            ...anyStatus,
          },
        );
      expect((await send()).status).toBe(401);
      verdict = "SUCCESS";
      expect((await send()).status).toBe(200);
      expect((await send()).status).toBe(200);
      expect(await commission(order.id)).toMatchObject({ held: true });
      const { disputes } = await getRuntime(container);
      await disputes.remind();
      expect(await alertsSent()).toHaveLength(2);
    });

    it("refuses forged messages, and leaves the other webhooks to Medusa", async () => {
      await buyWithCommission({ id: "pi_disputed" });
      const { disputeStore } = await getRuntime(getContainer());
      expect((await stripe({}, { secret: "whsec_forged" })).status).toBe(401);
      expect(await disputeStore.listPaymentDisputes({})).toHaveLength(0);
      const other = { type: "payment_intent.created", data: { object: {} } };
      expect((await api.post("/hooks/payment/stripe_stripe", other, anyStatus)).status).toBe(200);
      const nothing = await api.post("/hooks/payment/unknown", other, anyStatus);
      expect(nothing.status).toBe(400);
    });

    it("keeps a dispute about an unknown payment, and lets a manager close it", async () => {
      await stripe({ payment_intent: "pi_elsewhere" });
      const { disputeStore } = await getRuntime(getContainer());
      const [dispute] = await disputeStore.listPaymentDisputes({});
      expect(dispute!.order_id).toBeNull();
      const support = (await adminHeaders(getContainer(), true, "SUPPORT")).config;
      const manager = await adminHeaders(getContainer(), true, "MANAGER");
      const path = `/admin/moduler/disputes/${dispute!.id}`;
      expect((await api.post(path, { status: "WON" }, support)).status).toBe(403);
      expect((await api.post(path, { status: "WON" }, manager.config)).status).toBe(204);
      expect((await api.post(path, { status: "LOST" }, manager.config)).status).toBe(400);
      expect(await disputeStore.retrievePaymentDispute(dispute!.id)).toMatchObject({
        status: "WON",
        closed_by: manager.userId,
      });
    });
  },
});
