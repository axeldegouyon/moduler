import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Modules } from "@medusajs/framework/utils";
import catalog from "../app/catalog.json";
import {
  adminHeaders,
  APP,
  eventually,
  getRuntime,
  operators,
  seedStore,
  Shopper,
  signIn,
  TEST_ENV,
} from "./helpers";

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: { ...TEST_ENV },
  testSuite: ({ api, getContainer }) => {
    const anyStatus = { validateStatus: () => true };
    const password = "a long password";
    let shopper: Shopper;
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      shopper = new Shopper(api, publishableKey);
    });

    /** Read the link of the last invitation. */
    const inviteToken = async (email: string) => {
      const [sent] = await getContainer()
        .resolve(Modules.NOTIFICATION)
        .listNotifications(
          { template: "operator_invite", to: email },
          { order: { created_at: "DESC" } },
        );
      return new URL(String(sent!.data!.invite_url)).searchParams.get("token")!;
    };
    /** Accept an invitation, as Medusa's page does. */
    const accept = async (token: string, email: string, signUpAs = email) => {
      const { data } = await api.post("/auth/user/emailpass/register", {
        email: signUpAs,
        password,
      });
      return api.post(
        `/admin/invites/accept?token=${token}`,
        { email, first_name: "New", last_name: "Person" },
        { headers: { authorization: `Bearer ${data.token}` }, ...anyStatus },
      );
    };

    it("invites someone, who gets the role that was chosen and nothing more", async () => {
      const owner = await adminHeaders(getContainer());
      const invited = { email: "new@example.com", role: "MANAGER", phone: "+33 6 12 34 56 78" };
      expect((await api.post("/admin/moduler/accounts", invited, owner.config)).status).toBe(201);
      expect((await api.post("/admin/moduler/accounts", invited, owner.config)).status).toBe(422);
      const other = { email: "boss@example.com", role: "OWNER" };
      await api.post("/admin/moduler/accounts", other, owner.config);

      // The invitation of one role must not open the account of another.
      const token = await inviteToken(invited.email);
      expect((await accept(token, other.email, "thief@example.com")).status).toBe(400);
      expect((await accept(token, invited.email)).status).toBe(200);

      const { data } = await api.get("/admin/moduler/accounts", owner.config);
      const account = data.accounts.find(({ email }: { email: string }) => email === invited.email);
      expect(account).toMatchObject({ first_name: "New", phone: invited.phone, role: "MANAGER" });
      const { accounts } = await getRuntime(getContainer());
      const [user] = await getContainer().resolve(Modules.USER).listUsers({ email: invited.email });
      expect(await accounts.roleOf(user!.id)).toBe("MANAGER");
    });

    it("closes the admin by role, and at once when a role changes", async () => {
      const container = getContainer();
      const owner = await adminHeaders(container);
      const manager = await adminHeaders(container, true, "MANAGER");
      const support = await adminHeaders(container, true, "SUPPORT");
      const nobody = await adminHeaders(container, true, null);
      const status = async (who: typeof owner, path: string) =>
        (await api.get(`/admin/${path}`, who.config)).status;
      expect(await status(manager, "products")).toBe(200);
      expect(await status(manager, "moduler/economics")).toBe(200);
      expect(await status(manager, "moduler/settings")).toBe(403);
      expect(await status(manager, "moduler/suppliers")).toBe(403);
      expect(await status(manager, "invites")).toBe(403);
      expect(await status(support, "orders")).toBe(200);
      expect(await status(support, "customers")).toBe(200);
      expect(await status(support, "moduler/economics")).toBe(403);
      expect(await status(nobody, "orders")).toBe(403);
      expect(await status(nobody, "users/me")).toBe(200);
      // The route is found whatever its case, so the guard must hold too.
      for (const path of [
        "MODULER/settings",
        "moduler/Settings",
        "API-KEYS",
        "moduler//settings",
      ]) {
        expect([path, await status(support, path)]).not.toEqual([path, 200]);
      }
      expect((await api.get("/ADMIN/api-keys", support.config)).status).not.toBe(200);
      expect((await api.get("/Admin/orders", nobody.config)).status).not.toBe(200);

      const { accountStore } = await getRuntime(container);
      const [account] = await accountStore.listOperatorAccounts({ user_id: manager.userId });
      const path = `/admin/moduler/accounts/${account!.id}`;
      await api.post(path, { role: "SUPPORT" }, owner.config);
      expect(await status(manager, "campaigns")).toBe(403);
      await api.delete(path, owner.config);
      expect(await status(manager, "orders")).toBe(403);
    });

    it("changes the email used to sign in, and refuses to remove the last owner", async () => {
      const container = getContainer();
      await operators().createOperator(container, { email: "first@example.com", password });
      const { accountStore } = await getRuntime(container);
      const [first] = await accountStore.listOperatorAccounts({ email: "first@example.com" });
      const manager = await adminHeaders(container, true, "OWNER");
      const [self] = await accountStore.listOperatorAccounts({ user_id: manager.userId });
      const post = (id: string, body: object) =>
        api.post(`/admin/moduler/accounts/${id}`, body, manager.config);
      expect((await post(first!.id, { email: "renamed@example.com" })).status).toBe(204);
      expect((await post(first!.id, { email: manager.email })).status).toBe(422);
      const signedIn = await api.post("/auth/user/emailpass", {
        email: "renamed@example.com",
        password,
      });
      expect(signedIn.data.token).toBeTruthy();

      const remove = (id: string) => api.delete(`/admin/moduler/accounts/${id}`, manager.config);
      expect((await remove(self!.id)).status).toBe(400);
      expect((await remove(first!.id)).status).toBe(204);
      expect((await post(self!.id, { role: "SUPPORT" })).status).toBe(400);
      expect((await api.delete(`/admin/users/${manager.userId}`, manager.config)).status).toBe(403);
    });

    it("records who changed what, in Medusa's screens and in Moduler's", async () => {
      const container = getContainer();
      const owner = await adminHeaders(container);
      const support = await adminHeaders(container, true, "SUPPORT");
      const values = { "returns.windowDays": 30, "identity.supportEmail": "secret@example.com" };
      await api.post("/admin/moduler/settings", { values }, owner.config);
      const { data } = await api.get("/admin/products?limit=1", owner.config);
      const productId = data.products[0].id;
      await api.post(`/admin/products/${productId}`, { subtitle: "Private" }, owner.config);
      await api.post(`/admin/products/${productId}`, { subtitle: "Private" }, support.config);
      const read = async (query = "") =>
        (await api.get(`/admin/moduler/logs/audit?${query}`, owner.config)).data;
      const { changes } = await eventually(async () => {
        const log = await read();
        return log.count === 3 && log;
      });
      const byAction = (outcome: string, action: string) =>
        changes.find(
          (row: Record<string, string>) => row.action === action && row.outcome === outcome,
        );
      expect(byAction("DONE", "settings.update")).toMatchObject({
        actor_email: owner.email,
        changes: ["returns.windowDays: 14 → 30", "identity.supportEmail"],
      });
      expect(byAction("DONE", "products.update")).toMatchObject({
        resource_id: productId,
        changes: ["subtitle"],
      });
      expect(byAction("REFUSED", "products.update")).toMatchObject({ actor_email: support.email });
      expect(JSON.stringify(changes)).not.toMatch(/Private|secret@/);
      expect((await read(`text=${encodeURIComponent(support.email)}`)).count).toBe(1);
      expect((await api.get("/admin/moduler/logs/audit", support.config)).status).toBe(403);
      const store = container.resolve("activityLogs") as {
        updateAuditLogs(row: object): Promise<unknown>;
      };
      await expect(
        store.updateAuditLogs({ id: changes[0].id, actor_email: "other@example.com" }),
      ).rejects.toThrow("cannot be changed");
    });

    it("records sign-ins, and slows an address that guesses", async () => {
      const container = getContainer();
      const operator = { email: "first@example.com", password };
      await operators().createOperator(container, operator);
      const attempt = (body: object, path = "/auth/user/emailpass") =>
        api.post(path, body, anyStatus);
      expect((await attempt(operator)).status).toBe(200);
      const wrong = { ...operator, password: "wrong password" };
      const statuses: number[] = [];
      for (let index = 0; index < 7; index++) statuses.push((await attempt(wrong)).status);
      expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429]);
      // Even the right password waits, whatever the way the path is written.
      expect((await attempt(operator)).status).toBe(429);
      expect((await attempt(operator, "/AUTH/user/emailpass")).status).not.toBe(200);
      expect((await attempt(operator, "/auth/User/Emailpass")).status).not.toBe(200);
      const viaGet = await api.get(
        `/auth/user/emailpass?email=${operator.email}&password=${encodeURIComponent(password)}`,
        anyStatus,
      );
      expect(viaGet.status).toBe(404);

      await signIn(shopper, container, "shopper@example.com");
      const owner = await adminHeaders(container);
      const { data } = await api.get("/admin/moduler/logs/auth?limit=100", owner.config);
      const count = (outcome: string, method = "PASSWORD") =>
        data.sign_ins.filter(
          (row: Record<string, string>) => row.outcome === outcome && row.method === method,
        ).length;
      expect([count("SUCCEEDED"), count("FAILED")]).toEqual([1, 5]);
      expect(count("DELAYED")).toBeGreaterThanOrEqual(3);
      expect(count("SUCCEEDED", "EMAIL_LINK")).toBe(1);
      expect(JSON.stringify(data)).not.toContain('password"');
    });

    it("exports and erases the sign-ins of a customer, not those of an operator", async () => {
      const container = getContainer();
      const { logs, privacy } = await getRuntime(container);
      const email = "shopper@example.com";
      await signIn(shopper, container, email);
      await logs.recordSignIn({ actor_type: "user", method: "PASSWORD", outcome: "FAILED", email });
      expect((await privacy.export(email)).sign_ins).toHaveLength(1);
      await privacy.erase(email);
      const { rows } = await logs.findSignIns({ limit: 10, offset: 0 });
      expect(rows.map(({ actor_type }) => actor_type)).toEqual(["user"]);
    });

    it("stops sending links to an email after a few, and says nothing", async () => {
      const answers = [];
      for (let index = 0; index < 5; index++) {
        answers.push(
          await shopper.post("/store/moduler/sign-in", { email: "a@example.com", locale: "en" }),
        );
      }
      expect(new Set(answers.map(({ status }) => status)).size).toBe(1);
      const sent = await getContainer()
        .resolve(Modules.NOTIFICATION)
        .listNotifications({ template: "customer_sign_in", to: "a@example.com" });
      // Two links asked for in the same second are the same link, which is sent once.
      expect(sent.length).toBeLessThanOrEqual(3);
      const { guard } = await getRuntime(getContainer());
      expect(await guard.mayEmail("a@example.com")).toBe(false);
    });
  },
});
