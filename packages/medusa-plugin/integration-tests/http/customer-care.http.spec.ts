import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import catalog from "../app/catalog.json";
import { adminHeaders, APP, getRuntime, seedStore, Shopper, TEST_ENV } from "./helpers";

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: TEST_ENV,
  testSuite: ({ api, getContainer }) => {
    let shopper: Shopper;
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      shopper = new Shopper(api, publishableKey);
    });

    const buyRouted = async (items = [{ sku: "MUG", quantity: 2 }], options?: object) => {
      const { lifecycle, supply } = await getRuntime(getContainer());
      const order = await shopper.buy(items, options);
      await lifecycle.captureAndRoute(order.id);
      const [supplierOrder] = await supply.listSupplierOrders({ order_id: order.id });
      return { order, ref: supplierOrder.supplier_ref!, supplierOrderId: supplierOrder.id };
    };
    it("refuses to publish an unsafe product", async () => {
      const { config } = await adminHeaders(getContainer());
      const product = {
        title: "Unsafe",
        status: "published",
        options: [{ title: "Size", values: ["One"] }],
        variants: [{ title: "One", options: { Size: "One" }, prices: [], weight: 100 }],
      };
      const refused = await api.post("/admin/products", product, config);
      expect(refused.status).toBe(400);
      expect(refused.data.message).toContain("manufacturer_name");
      const draft = await api.post("/admin/products", { ...product, status: "draft" }, config);
      expect(draft.status).toBe(200);
    });

    it("shows approved claims only", async () => {
      const { data } = await shopper.get("/store/products?handle=sample-mug&fields=id");
      const url = `/store/moduler/products/${data.products[0].id}?locale=en`;
      expect((await shopper.get(url)).data).toMatchObject({ claims: [] });
      const { productInfo } = await getRuntime(getContainer());
      const claims = await productInfo.listApprovedClaims({ claim_text: "Dishwasher safe" });
      await productInfo.approveClaim(claims[0].id, "user_1");
      const shown = (await shopper.get(url)).data;
      expect(shown.claims).toEqual(["Dishwasher safe"]);
      expect(shown.safety).toMatchObject({ identifier: "MUG-2026", warnings: "Hot content." });
    });

    it("publishes a moderated review whose photo lost its metadata", async () => {
      const { order } = await buyRouted([{ sku: "MUG", quantity: 1 }]);
      const { reviews } = await getRuntime(getContainer());
      const token = (await reviews.issueInvite(order.id, 30))!;
      const opened = await shopper.post("/store/moduler/reviews/lookup", { token });
      const photo = await sharp({
        create: { width: 20, height: 20, channels: 3, background: "red" },
      })
        .withExif({ IFD0: { Copyright: "private-metadata" } })
        .jpeg()
        .toBuffer();
      expect(photo.includes("private-metadata")).toBe(true);
      const review = {
        line_id: opened.data.lines[0].id,
        rating: 5,
        body: "Great",
        display_name: "Sam",
        publish_consent: true,
        photos: [photo.toString("base64")],
      };
      const send = (over = {}) =>
        shopper.post("/store/moduler/reviews", {
          token,
          locale: "en",
          reviews: [{ ...review, ...over }],
        });
      const script = Buffer.from("<svg onload='alert(1)'/>").toString("base64");
      expect((await send({ photos: [script] })).status).toBe(400);
      expect((await send()).status).toBe(201);
      expect((await send()).status).toBe(400);
      const [saved] = await reviews.listReviews({}, { relations: ["photos"] });
      const url = `/store/moduler/products/${saved.product_id}/reviews`;
      expect((await shopper.get(url)).data.count).toBe(0);
      await reviews.moderate(saved.id, "PUBLISHED", "user_1");
      const shown = (await shopper.get(url)).data;
      expect(shown).toMatchObject({ count: 1, average: 5 });
      const { Modules } = await import("@medusajs/framework/utils");
      const stored = await getContainer()
        .resolve(Modules.FILE)
        .getAsBuffer(saved.photos[0].file_key);
      expect(stored.includes("private-metadata")).toBe(false);
      await (await getRuntime(getContainer())).reviewDesk.remove([saved.id]);
    });

    it("applies one code per order, and says why a code is refused", async () => {
      const container = getContainer();
      const { config } = await adminHeaders(container);
      const promotion = (code: string, over = {}) =>
        api.post(
          "/admin/promotions",
          {
            code,
            type: "standard",
            status: "active",
            application_method: {
              type: "percentage",
              target_type: "items",
              allocation: "across",
              value: 10,
              currency_code: "eur",
            },
            ...over,
          },
          config,
        );
      expect((await promotion("TEN")).status).toBe(200);
      await promotion("OTHER");
      await promotion("OLD", {
        campaign: { name: "Old", campaign_identifier: "old", ends_at: "2020-01-01T00:00:00Z" },
      });
      const cart = await shopper.cart([{ sku: "MUG", quantity: 1 }]);
      const apply = async (code: string) =>
        (await shopper.post("/store/moduler/cart-code", { cart_id: cart.id, code })).data;
      expect(await apply("NOPE")).toEqual({ applied: false, reason: "UNKNOWN" });
      expect(await apply("OLD")).toEqual({ applied: false, reason: "EXPIRED" });
      expect(await apply("ten")).toEqual({ applied: true, reason: null });
      expect(await apply("OTHER")).toEqual({ applied: true, reason: null });
      const read = await shopper.get(`/store/carts/${cart.id}?fields=discount_total,*promotions`);
      expect(read.data.cart.promotions.map((entry: { code: string }) => entry.code)).toEqual([
        "OTHER",
      ]);
      expect(read.data.cart.discount_total).toBe(2);
      const stacked = await shopper.post(`/store/carts/${cart.id}/promotions`, {
        promo_codes: ["TEN"],
      });
      expect(stacked.status).toBe(400);

      const code = await (
        await getRuntime(container)
      ).coupons.issueSingleUse("TEN", "someone@example.com", "test", 7);
      expect(await apply(code)).toEqual({ applied: false, reason: "OTHER_EMAIL" });
      const theirs = await shopper.cart([{ sku: "MUG", quantity: 1 }], {
        email: "someone@example.com",
      });
      const applied = await shopper.post("/store/moduler/cart-code", { cart_id: theirs.id, code });
      expect(applied.data).toEqual({ applied: true, reason: null });
      await shopper.ship(theirs.id);
      expect((await shopper.pay(theirs.id)).data.order.discount_total).toBe(2);
      const again = await shopper.cart([{ sku: "MUG", quantity: 1 }], {
        email: "someone@example.com",
      });
      const reused = await shopper.post("/store/moduler/cart-code", { cart_id: again.id, code });
      expect(reused.data).toEqual({ applied: false, reason: "USED_UP" });
    });

    it("exports, then erases, a person who confirms by email", async () => {
      const runtime = await getRuntime(getContainer());
      const subject = randomUUID();
      const { order } = await buyRouted([{ sku: "MUG", quantity: 1 }], {
        email: "Shopper@Example.com",
        metadata: { moduler_subject_id: subject },
      });
      await shopper.cart([{ sku: "MUG", quantity: 1 }], { email: "SHOPPER@example.com" });
      const contact = {
        email: "shopper@example.com",
        locale: "en",
        subject_id: subject,
        opt_in: true,
        source: "newsletter",
        policy_version: "1",
      };
      expect((await shopper.post("/store/moduler/contacts", contact)).status).toBe(204);
      const asked = await shopper.post("/store/moduler/privacy-requests", {
        email: "shopper@example.com",
        kind: "EXPORT",
        locale: "en",
      });
      expect(asked.status).toBe(202);
      const confirm = async (kind: "EXPORT" | "ERASE") => {
        const request = await runtime.eventStore.createPrivacyRequests({
          email_hash: "hash",
          kind,
          requested_at: new Date(),
        });
        const token = runtime.links.sign("privacy-request", `${request.id} shopper@example.com`, 1);
        return shopper.post("/store/moduler/privacy-requests/confirm", { token });
      };
      const exported = (await confirm("EXPORT")).data.data;
      expect(exported.orders).toHaveLength(1);
      expect(exported.events.length).toBeGreaterThan(1);

      expect((await confirm("ERASE")).data).toEqual({ kind: "ERASE", data: null });
      const left = JSON.stringify([
        await runtime.eventStore.listEventOutboxes({}),
        await getContainer().resolve("customer").listCustomers({}),
        await getContainer()
          .resolve("cart")
          .listCarts({ completed_at: null } as never),
        await getContainer().resolve("notification").listNotifications({}),
      ]);
      expect(left).not.toContain(subject);
      expect(left).not.toMatch(/shopper@example.com/i);
      // Invoices are kept by law.
      expect((await runtime.orders.read(order.id))!.email).toBe("Shopper@Example.com");
    });

    it("deletes an order and all it holds once its legal period ends, and not before", async () => {
      const runtime = await getRuntime(getContainer());
      const { Modules } = await import("@medusajs/framework/utils");
      const { order } = await buyRouted([{ sku: "MUG", quantity: 1 }]);
      const recent = await shopper.buy([{ sku: "MUG", quantity: 1 }], {
        email: "recent@example.com",
      });
      const token = (await runtime.reviews.issueInvite(order.id, 30))!;
      const { data } = await shopper.post("/store/moduler/reviews/lookup", { token });
      const review = {
        line_id: data.lines[0].id,
        rating: 5,
        body: "Great",
        display_name: "Sam",
        publish_consent: true,
        photos: [],
      };
      const sent = await shopper.post("/store/moduler/reviews", {
        token,
        locale: "en",
        reviews: [review],
      });
      expect(sent.status).toBe(201);

      const { subscriptionStore } = runtime;
      const subscription = await subscriptionStore.createSubscriptions({
        id: "subs_1",
        customer_id: "cus_1",
        variant_id: "variant_1",
        shipping_method_id: "method_1",
        shipping_address_id: "address_1",
        payment_method_ref: "pm_1",
        quantity: 1,
        interval_days: 30,
        next_renewal_on: "2015-02-01",
        amount: 20,
        currency_code: "eur",
        status: "CANCELLED",
        mandate_text: "I agree",
        mandate_version: "1",
        mandate_at: new Date("2015-01-01"),
        cancelled_at: new Date("2015-03-01"),
      });
      await subscriptionStore.createSubscriptionRenewals({
        subscription_id: subscription.id,
        renewal_on: "2015-02-01",
        amount: 20,
        currency_code: "eur",
      });

      const years = (count: number) => new Date(Date.now() + count * 365.25 * 86_400_000);
      await runtime.retention.purgeExpired(years(9.9));
      expect(await runtime.orders.read(order.id)).toBeTruthy();
      expect(await runtime.reviews.listReviews({})).toHaveLength(1);

      const orders = getContainer().resolve(Modules.ORDER);
      const { __pg_connection__: database } = getContainer().cradle as {
        __pg_connection__: {
          raw(sql: string, values?: unknown[]): Promise<{ rows: Record<string, string>[] }>;
        };
      };
      await database.raw(
        `update "order" set updated_at = now() - interval '11 years' where id = ?`,
        [order.id],
      );
      await runtime.retention.purgeExpired();
      const kept = await orders.listOrders({}, { select: ["id"] });
      expect(kept.map(({ id }) => id)).toEqual([recent.id]);
      expect(await subscriptionStore.listSubscriptions({})).toHaveLength(0);
      expect(await runtime.reviews.listReviews({})).toHaveLength(0);
      expect(await runtime.supply.listSupplierOrders({ order_id: order.id })).toHaveLength(0);

      // No table may keep who bought, whatever Medusa adds later. The run of the checkout is the
      // exception: Medusa deletes it after three days.
      const { rows } = await database.raw(
        `select c.table_name, c.column_name from information_schema.columns c
         join information_schema.tables t using (table_schema, table_name)
         where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
           and c.table_name <> 'workflow_execution'
           and c.data_type in ('text', 'jsonb', 'character varying')`,
      );
      const holding = await Promise.all(
        rows.map(async ({ table_name, column_name }) => {
          const found = await database.raw(
            `select 1 from "${table_name}" where "${column_name}"::text ilike '%shopper@example.com%' limit 1`,
          );
          return found.rows.length > 0 ? [`${table_name}.${column_name}`] : [];
        }),
      );
      expect(holding.flat()).toEqual([]);
    });
  },
});
