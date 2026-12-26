import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { createHmac } from "node:crypto";
import catalog from "../app/catalog.json";
import {
  adminHeaders,
  APP,
  eventually,
  getRuntime,
  seedStore,
  Shopper,
  signIn,
  TEST_ENV,
} from "./helpers";

const CREATOR = "creator@example.com";

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: TEST_ENV,
  testSuite: ({ api, getContainer }) => {
    let shopper: Shopper;
    let runtime: Awaited<ReturnType<typeof getRuntime>>;
    let userId: string;
    let config: Awaited<ReturnType<typeof adminHeaders>>["config"];
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      shopper = new Shopper(api, publishableKey);
      runtime = await getRuntime(getContainer());
      ({ userId, config } = await adminHeaders(getContainer()));
    });
    afterEach(() => jest.restoreAllMocks());
    const get = (path: string) => api.get(`/admin/moduler/${path}`, config);
    const post = (path: string, body: object = {}) =>
      api.post(`/admin/moduler/${path}`, body, config);

    it("answers every page of the admin, and nobody else", async () => {
      const today = new Date().toISOString().slice(0, 10);
      const product = (await shopper.get("/store/products?fields=id&limit=1")).data.products[0].id;
      const pages = [
        "supplier-orders?queue=true",
        "supplier",
        "suppliers",
        "settings",
        `products/${product}`,
        `products/${product}/subscription`,
        "reviews",
        "affiliates",
        "commissions",
        "commissions?format=csv",
        "payouts",
        "subscriptions",
        "coupons",
        "withdrawals?order_id=order_1",
        "economics",
        "economics?format=csv",
        `pnl?from=${today}&to=${today}`,
        `pnl?from=${today}&to=${today}&format=csv`,
        "webhooks",
      ];
      for (const page of pages) {
        expect([page, (await get(page)).status]).toEqual([page, 200]);
        const anonymous = await api.get(`/admin/moduler/${page}`, { validateStatus: () => true });
        expect([page, anonymous.status]).toEqual([page, 401]);
      }
    });

    it("counts today a refund on an order of last month", async () => {
      const today = new Date().toISOString().slice(0, 10);
      const order = await shopper.buy([{ sku: "SET", quantity: 1 }]);
      await runtime.lifecycle.captureAndRoute(order.id);
      const [payment] = (await runtime.orders.read(order.id))!.payments;
      const refund = { amount: 5 };
      await api.post(`/admin/payments/${payment!.id}/refund`, refund, config);
      const past = new Date(Date.now() - 40 * 86_400_000);
      await getContainer()
        .resolve("__pg_connection__")
        .raw('update "order" set created_at = ?, updated_at = ? where id = ?', [
          past,
          past,
          order.id,
        ]);
      const { data } = await get(`pnl?from=${today}&to=${today}`);
      expect(data.days[0]).toMatchObject({ orders: 0, revenue: 0 });
      expect(data.days[0].refunds).toBeGreaterThan(0);
    });

    it("chooses the subscription intervals of a product, and keeps the rest of it", async () => {
      const fields = "fields=id,metadata";
      const read = async () =>
        (await shopper.get(`/store/products?handle=sample-mug&${fields}`)).data.products[0];
      const { id, metadata } = await read();
      const path = `products/${id}/subscription`;
      expect((await get(path)).data).toEqual({
        intervals_days: [30, 60],
        notice_days: 3,
        is_enabled: true,
      });
      expect((await post(path, { intervals_days: [45, 14, 45] })).status).toBe(204);
      expect((await get(path)).data.intervals_days).toEqual([14, 45]);
      for (const intervals_days of [[0], [7.5], ["30"], [null], "30", [3]]) {
        expect([intervals_days, (await post(path, { intervals_days })).status]).toEqual([
          intervals_days,
          400,
        ]);
      }
      expect(
        (await post("products/prod_unknown/subscription", { intervals_days: [] })).status,
      ).toBe(404);
      expect((await post(path, { intervals_days: [] })).status).toBe(204);
      expect((await read()).metadata).toEqual({ ...metadata, subscription_intervals_days: [] });
    });

    it("places a queued order by hand, then enters its tracking", async () => {
      const { sandbox } = globalThis as unknown as {
        sandbox: import("@modulerjs/supplier-testkit").SandboxSupplierAdapter;
      };
      jest.spyOn(sandbox, "placeOrder").mockRejectedValue(new Error("down"));
      const order = await shopper.buy([{ sku: "SET", quantity: 1 }]);
      await runtime.lifecycle.captureAndRoute(order.id);
      const [pending] = await runtime.supply.listSupplierOrders({ order_id: order.id });
      await runtime.supply.updateSupplierOrders({
        id: pending.id,
        handoff_status: "IN_MANUAL_QUEUE",
      });
      const { data } = await get("supplier-orders?queue=true");
      expect(data.supplier_orders[0].recipient.address1).toBe("1 Secret Street");
      expect(
        data.supplier_orders[0].lines
          .map((line: { supplier_product: { supplier_sku: string }; quantity: number }) => [
            line.supplier_product.supplier_sku,
            line.quantity,
          ])
          .sort(),
      ).toEqual([
        ["S-BOWL", 1],
        ["S-MUG", 2],
      ]);
      const placed = await post(`supplier-orders/${pending.id}/placed`, {
        supplier_ref: "PORTAL-1",
      });
      expect(placed.status).toBe(204);
      const progress = await post(`supplier-orders/${pending.id}/progress`, {
        stage: "SHIPPED",
        carrier: "Sample Post",
        tracking_number: "TRACK-1",
      });
      expect(progress.status).toBe(204);
      const [shipped] = await runtime.supply.listSupplierOrders(
        { order_id: order.id },
        { relations: ["shipments", "stage_events"] },
      );
      expect(shipped).toMatchObject({ handoff_status: "SUBMITTED", stage: "SHIPPED" });
      expect(shipped.shipments[0].tracking_number).toBe("TRACK-1");
      expect(shipped.stage_events.map((event) => event.recorded_by)).toContain(userId);
      expect((await get("supplier-orders?queue=true")).data.count).toBe(0);
      const detail = (await get(`supplier-orders?order_id=${order.id}`)).data.supplier_orders[0];
      expect(detail.recipient).toBeUndefined();
    });

    it("maps supplier products from a CSV, or refuses the whole file", async () => {
      const header = "sku,supplier_sku,unit_cost,currency_code,stock";
      const bad = await post("supplier/products", {
        csv: `${header}\nMUG,A,3,eur,5\nNONE,B,1,eur,`,
      });
      expect(bad.status).toBe(404);
      expect(bad.data.message).toContain("NONE");
      const good = await post("supplier/products", { csv: `${header}\nMUG,A-1,3.5,eur,5` });
      expect(good.data.products).toBe(1);
      const [mapped] = await runtime.supply.listSupplierProducts({
        variant_id: await shopper.variantId("MUG"),
      });
      expect(mapped).toMatchObject({ supplier_sku: "A-1", stock_qty: 5 });
    });

    it("moderates, approves and records who did it", async () => {
      const { data } = await shopper.get("/store/products?handle=sample-mug&fields=id");
      const { claims } = (await get(`products/${data.products[0].id}`)).data;
      const claim = (text: string) =>
        claims.find((row: { claim_text: string }) => row.claim_text === text).id;
      expect((await post(`claims/${claim("Unbreakable")}/approve`)).status).toBe(400);
      expect((await post(`claims/${claim("Dishwasher safe")}/approve`)).status).toBe(204);
      const approved = await runtime.productInfo.retrieveApprovedClaim(claim("Dishwasher safe"));
      expect(approved).toMatchObject({ approved_by: userId, approved_at: expect.any(Date) });
    });

    it("credits, approves and pays an affiliate, who sees only their own account", async () => {
      await api.post(
        "/admin/promotions",
        {
          code: "CREATOR10",
          type: "standard",
          status: "active",
          application_method: {
            type: "percentage",
            target_type: "items",
            allocation: "across",
            value: 10,
            currency_code: "eur",
          },
        },
        config,
      );
      const affiliate = {
        handle: "creator",
        display_name: "Sample Creator",
        contact_email: CREATOR,
        codes: ["CREATOR10"],
      };
      const { id } = (await post("affiliates", affiliate)).data;
      expect((await post("affiliates", affiliate)).status).toBeGreaterThanOrEqual(400);
      expect((await shopper.get("/store/moduler/affiliates/creator")).data.affiliate).toEqual({
        name: "Sample Creator",
        code: "CREATOR10",
      });

      const cart = await shopper.cart([{ sku: "MUG", quantity: 1 }]);
      await shopper.post("/store/moduler/cart-code", { cart_id: cart.id, code: "CREATOR10" });
      await shopper.ship(cart.id);
      const order = (await shopper.pay(cart.id)).data.order;
      const [entry] = await runtime.affiliates.listCommissionEntries({ order_id: order.id });
      // 20 minus 10 %, without 20 % VAT, at the default rate of 10 %.
      expect(Number(entry.amount)).toBe(1.5);
      await runtime.affiliates.scheduleApproval(order.id, new Date(Date.now() - 1000));
      await runtime.affiliates.approveDueCommissions();

      await post("payouts/run");
      const missing = await getContainer()
        .resolve("notification")
        .listNotifications({ template: "affiliate_payout_method_missing" });
      expect(missing).toHaveLength(1);
      expect((await shopper.get("/store/moduler/affiliate-portal/me")).status).toBe(401);
      const portal = await signIn(shopper, getContainer(), CREATOR, "affiliate");
      const method = await portal.post("/store/moduler/affiliate-portal/payout-method", {
        provider: "PAYPAL",
        email: "paypal@example.com",
        locale: "en",
      });
      expect(method.data).toEqual({ url: null });

      const { payout_ids } = (await post("payouts/run")).data;
      expect(payout_ids).toHaveLength(1);
      const calls: { url: string; body: string }[] = [];
      jest.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
        calls.push({ url: String(url), body: String(init?.body ?? "") });
        return String(url).endsWith("/token")
          ? Response.json({ access_token: "token", expires_in: 3600 })
          : String(url).endsWith("/verify-webhook-signature")
            ? Response.json({ verification_status: "SUCCESS" })
            : Response.json({ batch_header: { payout_batch_id: "BATCH-1" } });
      });
      expect(calls).toHaveLength(0);
      expect((await post("payouts", { payout_ids })).data.approved).toEqual(payout_ids);
      expect((await post("payouts", { payout_ids })).data.approved).toEqual([]);
      const sent = calls.filter((call) => call.url.endsWith("/v1/payments/payouts"));
      expect(sent).toHaveLength(1);
      expect(sent[0].body).toContain("paypal@example.com");

      const webhook = JSON.stringify({
        id: "WH-EVENT-1",
        event_type: "PAYMENT.PAYOUTS-ITEM.SUCCEEDED",
        resource: { payout_batch_id: "BATCH-1", transaction_status: "SUCCESS" },
      });
      const headers = Object.fromEntries(
        ["auth-algo", "cert-url", "transmission-id", "transmission-sig", "transmission-time"].map(
          (name) => [`paypal-${name}`, "x"],
        ),
      );
      const received = await api.post("/hooks/moduler/payouts/paypal", webhook, {
        headers: { ...headers, "content-type": "application/json" },
        validateStatus: () => true,
      });
      expect(received.status).toBe(200);
      const me = (await portal.get("/store/moduler/affiliate-portal/me")).data;
      expect(me).toMatchObject({
        codes: ["CREATOR10"],
        totals: [{ currency_code: "eur", status: "PAID", amount: 1.5 }],
        payout_method: { provider: "PAYPAL", ready: true, account: "p…@example.com" },
      });
      expect(JSON.stringify(me)).not.toMatch(/order_|shopper@/);
      const csv = await get("commissions?status=PAID&format=csv");
      expect(csv.data).toContain("BATCH-1");
      const [payout] = await runtime.affiliates.listAffiliatePayouts({ affiliate_id: id });
      expect(payout).toMatchObject({ approved_by: userId, status: "PAID" });
    });

    it("follows a connected Stripe account and refuses forged webhooks", async () => {
      const { id } = (
        await post("affiliates", {
          handle: "creator",
          display_name: "Sample Creator",
          contact_email: CREATOR,
        })
      ).data;
      await runtime.affiliates.updateAffiliates({
        id,
        payout_provider: "STRIPE",
        payout_account: "acct_1",
      });
      const body = JSON.stringify({
        id: "evt_1",
        type: "account.updated",
        data: {
          object: {
            id: "acct_1",
            payouts_enabled: true,
            capabilities: { transfers: "active" },
          },
        },
      });
      const send = (secret: string) => {
        const time = Math.floor(Date.now() / 1000);
        const v1 = createHmac("sha256", secret).update(`${time}.${body}`).digest("hex");
        return api.post("/hooks/moduler/payouts/stripe", body, {
          headers: { "content-type": "application/json", "stripe-signature": `t=${time},v1=${v1}` },
          validateStatus: () => true,
        });
      };
      const ready = async () =>
        (await runtime.affiliates.retrieveAffiliate(id)).payout_ready_at !== null;
      expect((await send("wrong")).status).toBe(401);
      expect(await ready()).toBe(false);
      expect((await send(TEST_ENV.STRIPE_CONNECT_WEBHOOK_SECRET)).status).toBe(200);
      expect(await ready()).toBe(true);
    });

    it("manages webhook endpoints without showing a secret twice", async () => {
      const endpoint = {
        url: "https://crm.example.com/hook",
        event_types: ["order.placed"],
        purpose: "OPERATIONS",
      };
      expect((await post("webhooks", { ...endpoint, url: "https://10.0.0.1/x" })).status).toBe(400);
      const created = (await post("webhooks", endpoint)).data;
      const listed = await get("webhooks");
      expect(JSON.stringify(listed.data)).not.toContain("secret");
      expect(listed.data.endpoints[0].updated_by).toBe(userId);
      await shopper.buy([{ sku: "MUG", quantity: 1 }]);
      const [delivery] = await eventually(async () => {
        const { data } = await get(`webhooks/${created.id}/deliveries`);
        return data.count > 0 && data.deliveries;
      });
      expect(delivery).toMatchObject({ event_name: "order.placed", status: "PENDING" });
      const rotated = (await post(`webhooks/${created.id}/secret`)).data.secret;
      expect(rotated).not.toBe(created.secret);
      expect((await api.delete(`/admin/moduler/webhooks/${created.id}`, config)).status).toBe(204);
    });
  },
});
