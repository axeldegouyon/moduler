import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Modules } from "@medusajs/framework/utils";
import { randomUUID } from "node:crypto";
import catalog from "../app/catalog.json";
import {
  adminHeaders,
  APP,
  eventually,
  getRuntime,
  operators,
  seedStore,
  Shopper,
  TEST_ENV,
} from "./helpers";

jest.setTimeout(45_000);

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: { ...TEST_ENV, TEST_RATE_LIMIT: "30" },
  testSuite: ({ api, getContainer }) => {
    let shopper: Shopper;
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      shopper = new Shopper(api, publishableKey);
    });

    it("keeps the admin closed without a session or a second factor", async () => {
      const anonymous = { validateStatus: () => true };
      expect((await api.get("/admin/orders", anonymous)).status).toBe(401);
      const single = await adminHeaders(getContainer(), false);
      expect((await api.get("/admin/orders", single.config)).status).toBe(403);
      expect((await api.get("/admin/products", single.config)).status).toBe(403);
      // What the profile page needs, so that a second factor can be set up.
      for (const path of ["users/me", "modules", "layouts/profile.details/configuration"]) {
        expect((await api.get(`/admin/${path}`, single.config)).status).toBe(200);
      }
      const factor = await api.post("/auth/mfa/factors", { provider: "totp" }, single.config);
      expect(factor.status).toBe(200);
      expect((await api.post("/admin/stores/x", {}, single.config)).status).toBe(403);
      expect((await api.get("/admin/layouts/../orders", single.config)).status).toBe(403);
      expect((await api.get("/admin/layouts/%2e%2e/orders", single.config)).status).not.toBe(200);
      const double = await adminHeaders(getContainer());
      expect((await api.get("/admin/orders", double.config)).status).toBe(200);
    });

    it("refuses a short admin password", async () => {
      const body = { email: "operator@example.com", password: "short" };
      const { status } = await api.post("/auth/user/emailpass/register", body, {
        validateStatus: () => true,
      });
      expect(status).toBe(400);
    });

    it("creates the operator of a deployment once, who can sign in", async () => {
      const container = getContainer();
      const { createOperator } = operators();
      const operator = { email: "first@example.com", password: "a long password" };
      await expect(createOperator(container, { ...operator, password: "short" })).rejects.toThrow(
        "at least 12 characters",
      );
      expect(await createOperator(container, operator)).toBe(true);
      expect(await createOperator(container, { ...operator, password: "another password" })).toBe(
        false,
      );
      const signIn = await api.post("/auth/user/emailpass", operator);
      expect(signIn.data.token).toBeTruthy();
      const other = await api.post(
        "/auth/user/emailpass",
        { ...operator, password: "another password" },
        { validateStatus: () => true },
      );
      expect(other.status).toBe(401);
    });

    it("emails a forgotten password link to operators only", async () => {
      const container = getContainer();
      const { userId } = await adminHeaders(container);
      const { email } = await container.resolve(Modules.USER).retrieveUser(userId);
      const ask = (identifier: string, actor = "user") =>
        api.post(
          `/auth/${actor}/emailpass/reset-password`,
          { identifier },
          { validateStatus: () => true },
        );
      const unknown = await ask("nobody@example.com");
      expect((await ask(email, "affiliate")).status).toBeGreaterThanOrEqual(400);
      const known = await ask(email);
      expect([known.status, known.data]).toEqual([unknown.status, unknown.data]);
      const sent = await eventually(async () => {
        const all = await container.resolve(Modules.NOTIFICATION).listNotifications({
          template: "operator_password_reset",
        });
        return all.length > 0 && all;
      });
      expect(sent.map(({ to }) => to)).toEqual([email]);
      const link = new URL(String(sent[0].data!.reset_url));
      expect(link.pathname).toBe("/app/reset-password");
      expect(link.searchParams.get("token")).toBeTruthy();
    });

    it("throttles lookups, and never tells whether an order exists", async () => {
      const order = await shopper.buy([{ sku: "MUG", quantity: 1 }]);
      const lookup = (order_number: number, email: string) =>
        shopper.post("/store/moduler/order-status", { order_number, email });
      const wrongEmail = await lookup(order.display_id, "other@example.com");
      const wrongNumber = await lookup(9999, "shopper@example.com");
      expect(wrongEmail.status).toBe(404);
      expect(wrongEmail.data).toEqual(wrongNumber.data);
      const found = await lookup(order.display_id, "SHOPPER@example.com");
      expect(found.data.order).toMatchObject({ first_name: "Sample", city: "Paris" });
      expect(JSON.stringify(found.data)).not.toMatch(/Secret Street|75001|33612345678|shopper@/);
      const statuses = await Promise.all(
        Array.from({ length: 40 }, () => lookup(9999, "a@example.com")),
      );
      expect(statuses.filter(({ status }) => status === 429).length).toBeGreaterThan(5);
    });

    it("accepts only listed events and properties from a browser", async () => {
      const { eventStore } = getRuntime(getContainer());
      const event = {
        event_id: randomUUID(),
        name: "product.viewed",
        subject_id: randomUUID(),
        properties: { product_id: "prod_1" },
      };
      const post = (over: object) => shopper.post("/store/moduler/events", { ...event, ...over });
      expect((await post({})).status).toBe(202);
      expect((await post({})).status).toBe(202);
      expect((await post({ name: "order.placed" })).status).toBe(400);
      const leaking = { event_id: randomUUID(), properties: { product_id: "p", note: "a@b.co" } };
      const refused = await post(leaking);
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.data)).not.toContain("a@b.co");
      expect(await eventStore.listEventOutboxes({ name: "product.viewed" })).toHaveLength(1);
    });

    it("checks the signature of a supplier callback, then processes it once", async () => {
      const { supply, eventStore } = getRuntime(getContainer());
      const { sandbox } = globalThis as unknown as {
        sandbox: import("@modulerjs/supplier-testkit").SandboxSupplierAdapter;
      };
      const order = await shopper.buy([{ sku: "MUG", quantity: 1 }]);
      await getRuntime(getContainer()).lifecycle.captureAndRoute(order.id);
      const [{ supplier_ref }] = await supply.listSupplierOrders({ order_id: order.id });
      sandbox.setStatus(supplier_ref!, "packing");
      const { rawBody, headers } = sandbox.signCallback(supplier_ref!, "callback-1");
      const send = (body: string) =>
        api.post("/hooks/moduler/supplier", body, {
          headers: { ...headers, "content-type": "application/json" },
          validateStatus: () => true,
        });
      expect((await send(rawBody.replace("callback-1", "callback-2"))).status).toBe(401);
      expect((await send(rawBody)).status).toBe(200);
      expect((await send(rawBody)).status).toBe(200);
      expect((await supply.listSupplierOrders({ order_id: order.id }))[0].stage).toBe("PREPARING");
      expect(await eventStore.listInboundWebhooks({})).toHaveLength(1);
    });
  },
});
