import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import catalog from "../app/catalog.json";
import {
  ADDRESS,
  APP,
  eventually,
  fakeStripe,
  getRuntime,
  seedStore,
  Shopper,
  signIn,
  TEST_ENV,
} from "./helpers";

const EMAIL = "shopper@example.com";
const DAY = 86_400_000;

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: TEST_ENV,
  testSuite: ({ api, getContainer }) => {
    let guest: Shopper;
    let runtime: Awaited<ReturnType<typeof getRuntime>>;
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      guest = new Shopper(api, publishableKey);
      runtime = await getRuntime(getContainer());
      fakeStripe().behaviour.clear();
    });
    const events = async (name: string) => runtime.eventStore.listEventOutboxes({ name });
    const sentEmails = async (template: string) =>
      getContainer().resolve("notification").listNotifications({ template });

    /** Sign a customer in, with a default address and optionally a saved card. */
    const customer = async (withCard = true) => {
      const shopper = await signIn(guest, getContainer(), EMAIL);
      await shopper.post("/store/customers/me/addresses", {
        ...ADDRESS,
        is_default_shipping: true,
      });
      if (withCard) {
        const cart = await shopper.cart([{ sku: "MUG", quantity: 1 }]);
        await shopper.ship(cart.id);
        const collection = await shopper.post("/store/payment-collections", { cart_id: cart.id });
        await shopper.post(
          `/store/payment-collections/${collection.data.payment_collection.id}/payment-sessions`,
          { provider_id: "pp_stripe_stripe", data: { setup_future_usage: "off_session" } },
        );
        const placed = await shopper.post(`/store/carts/${cart.id}/complete`);
        expect(placed.data.type).toBe("order");
      }
      return shopper;
    };

    it("signs in by email link, once, and shows the orders placed as a guest", async () => {
      const order = await guest.buy([{ sku: "MUG", quantity: 1 }]);
      const asked = await guest.post("/store/moduler/sign-in", { email: EMAIL, locale: "en" });
      expect(asked.status).toBe(202);
      const [email] = await sentEmails("customer_sign_in");
      const token = String(email.data!.sign_in_url).split("#token=")[1];
      const confirm = () => guest.post("/store/moduler/sign-in/confirm", { token });
      const session = await confirm();
      expect(session.status).toBe(200);
      expect((await confirm()).status).toBe(401);
      const shopper = guest.as(session.data.token);
      const orders = await shopper.get("/store/orders");
      expect(orders.data.orders.map((entry: { id: string }) => entry.id)).toEqual([order.id]);
      expect((await guest.get("/store/orders")).status).toBe(401);
    });

    it("has no password to guess for customers", async () => {
      const body = { email: EMAIL, password: "a-long-password" };
      for (const path of ["/auth/customer/emailpass/register", "/auth/customer/emailpass"]) {
        expect((await guest.post(path, body)).status).toBeGreaterThanOrEqual(400);
      }
    });

    it("buys again in one click, exactly once", async () => {
      const shopper = await customer();
      const items = [{ variant_id: await guest.variantId("MUG"), quantity: 2 }];
      expect((await guest.post("/store/moduler/one-click", { items })).status).toBe(401);
      const { data } = await shopper.post("/store/moduler/one-click", { items });
      expect(data.cart.total).toBe(36 + data.cart.shipping_total);
      expect(data.cards).toEqual([expect.objectContaining({ brand: "visa", last4: "4242" })]);
      const before = fakeStripe().intents.size;
      const pay = () =>
        shopper.post(`/store/moduler/one-click/${data.cart.id}/pay`, { card_id: data.cards[0].id });
      const answers = await Promise.all([pay(), pay()]);
      const again = await pay();
      const numbers = [...answers, again].map((answer) => answer.data.order.order_number);
      expect(new Set(numbers).size).toBe(1);
      expect(fakeStripe().intents.size).toBe(before + 1);
    });

    it("asks for the bank's confirmation, then places the order", async () => {
      const shopper = await customer();
      const items = [{ variant_id: await guest.variantId("MUG"), quantity: 1 }];
      const { data } = await shopper.post("/store/moduler/one-click", { items });
      const [card] = data.cards;
      fakeStripe().behaviour.set(card.id, "requires_action");
      const pay = () =>
        shopper.post(`/store/moduler/one-click/${data.cart.id}/pay`, { card_id: card.id });
      const first = await pay();
      expect(first.data).toEqual({
        status: "CONFIRMATION_REQUIRED",
        client_secret: expect.any(String),
      });
      expect((await pay()).data.status).toBe("CONFIRMATION_REQUIRED");
      fakeStripe().intents.get(first.data.client_secret.replace("_secret", ""))!.status =
        "requires_capture";
      expect((await pay()).data.status).toBe("PAID");
    });

    it("says why a card is refused, and lets the customer try again", async () => {
      const shopper = await customer();
      const items = [{ variant_id: await guest.variantId("MUG"), quantity: 1 }];
      const { data } = await shopper.post("/store/moduler/one-click", { items });
      const [card] = data.cards;
      fakeStripe().behaviour.set(card.id, "insufficient_funds");
      const pay = () =>
        shopper.post(`/store/moduler/one-click/${data.cart.id}/pay`, { card_id: card.id });
      const refused = await pay();
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect(refused.data.message).toContain("insufficient_funds");
      fakeStripe().behaviour.clear();
      expect((await pay()).data.status).toBe("PAID");
    });

    it("keeps cards and prepared orders private", async () => {
      const shopper = await customer();
      const items = [{ variant_id: await guest.variantId("MUG"), quantity: 1 }];
      const { data } = await shopper.post("/store/moduler/one-click", { items });
      const card_id = data.cards[0].id;
      const other = await signIn(guest, getContainer(), "other@example.com");
      expect((await other.get("/store/moduler/cards")).data.cards).toEqual([]);
      expect((await other.delete(`/store/moduler/cards/${card_id}`)).status).toBe(404);
      const stolen = await other.post(`/store/moduler/one-click/${data.cart.id}/pay`, { card_id });
      expect(stolen.status).toBe(404);
      expect((await shopper.delete(`/store/moduler/cards/${card_id}`)).status).toBe(204);
      expect((await shopper.get("/store/moduler/cards")).data.cards).toEqual([]);
    });

    it("detaches the cards of a person who is erased, and deletes old emails", async () => {
      const shopper = await customer();
      const { privacy, retention } = await getRuntime(getContainer());
      await guest.post("/store/moduler/sign-in", { email: "other@example.com", locale: "en" });
      const emails = () => getContainer().resolve("notification").listNotifications({});
      const [card] = (await shopper.get("/store/moduler/cards")).data.cards;
      expect(fakeStripe().cards.has(card.id)).toBe(true);
      await privacy.erase(EMAIL);
      expect(fakeStripe().cards.has(card.id)).toBe(false);
      const recent = await emails();
      expect(recent.length).toBeGreaterThan(0);
      await retention.purgeExpired();
      expect(await emails()).toHaveLength(recent.length);
      await retention.purgeExpired(new Date(Date.now() + 31 * 86_400_000));
      expect(await emails()).toEqual([]);
    });

    describe("subscriptions", () => {
      const subscribe = async () => {
        const shopper = await customer(false);
        const cart = await shopper.cart([]);
        const added = await shopper.post("/store/moduler/subscriptions/items", {
          cart_id: cart.id,
          variant_id: await guest.variantId("MUG"),
          quantity: 1,
          interval_days: 30,
        });
        expect(added.status).toBe(204);
        await shopper.ship(cart.id);
        const session = async (data: object) => {
          const { data: created } = await shopper.post("/store/payment-collections", {
            cart_id: cart.id,
          });
          await shopper.post(
            `/store/payment-collections/${created.payment_collection.id}/payment-sessions`,
            { provider_id: "pp_stripe_stripe", data },
          );
          return shopper.post(`/store/carts/${cart.id}/complete`);
        };
        const refused = await session({});
        expect(refused.data.message).toContain("automatic charges");
        await shopper.post("/store/moduler/subscriptions/agreement", {
          cart_id: cart.id,
          mandate_text: "I agree to be charged every 30 days",
        });
        expect((await session({})).data.message).toContain("saved");
        const placed = await session({ setup_future_usage: "off_session" });
        expect(placed.data.type).toBe("order");
        expect(placed.data.order.item_total).toBe(18);
        const [subscription] = await eventually(async () => {
          const { data } = await shopper.get("/store/moduler/subscriptions");
          return data.subscriptions.length > 0 && data.subscriptions;
        });
        return { shopper, subscription };
      };
      const on = (day: string, offsetDays = 0) =>
        new Date(Date.parse(`${day}T12:00:00Z`) + offsetDays * DAY);
      /** Change how often the mug can be delivered, as an operator does. */
      const offer = async (intervalsDays: number[]) => {
        const { data } = await guest.get("/store/products?handle=sample-mug&fields=id");
        await runtime.subscriptions.offer(data.products[0].id, intervalsDays);
      };
      const renewals = () => runtime.subscriptionStore.listSubscriptionRenewals({});
      /** Move the notice into the past, as if the days had gone by. */
      const announce = async (day: string) => {
        await runtime.renewals.run(on(day, -3));
        const [renewal] = await runtime.subscriptionStore.listSubscriptionRenewals({
          renewal_on: day,
        });
        await runtime.subscriptionStore.updateSubscriptionRenewals({
          id: renewal.id,
          notified_at: on(day, -3),
        });
        return renewal;
      };

      it("announces, then charges once, and creates one normal order", async () => {
        const { subscription } = await subscribe();
        const day = subscription.next_renewal_on;
        await runtime.renewals.run(on(day, -4));
        expect(await renewals()).toHaveLength(0);
        await announce(day);
        const [notice] = await sentEmails("subscription_renewal_notice");
        expect(notice.data).toMatchObject({ renewal_on: day, amount: subscription.amount });
        const before = fakeStripe().intents.size;
        await Promise.all([runtime.renewals.run(on(day)), runtime.renewals.run(on(day))]);
        await runtime.renewals.run(on(day));
        const [renewal] = await renewals();
        expect(renewal).toMatchObject({ status: "PAID", order_id: expect.any(String) });
        expect(fakeStripe().intents.size).toBe(before + 1);
        const order = (await runtime.orders.read(renewal.order_id!))!;
        expect(order.total).toBe(subscription.amount);
        expect(await events("subscription.renewed")).toHaveLength(1);
        await eventually(
          async () =>
            (await runtime.supply.listSupplierOrders({ order_id: order.id })).length === 1,
        );
      });

      it("never charges a higher price before a new notice", async () => {
        const { subscription } = await subscribe();
        const day = subscription.next_renewal_on;
        const renewal = await announce(day);
        await runtime.subscriptionStore.updateSubscriptionRenewals({ id: renewal.id, amount: 1 });
        await runtime.renewals.run(on(day));
        const [waiting] = await renewals();
        expect(waiting).toMatchObject({ status: "PENDING", order_id: null });
        expect(Number(waiting.amount)).toBe(subscription.amount);
        expect(waiting.notified_at!.getTime()).toBeGreaterThan(Date.now() - DAY);
      });

      it("retries a refused card, then pauses without an order", async () => {
        const { shopper, subscription } = await subscribe();
        const day = subscription.next_renewal_on;
        fakeStripe().behaviour.set(subscription.card_id, "requires_action");
        await announce(day);
        await runtime.renewals.run(on(day));
        const [email] = await sentEmails("subscription_payment_failed");
        expect(email.data).toMatchObject({ confirmation_required: true });
        // The link of the email opens the bank's confirmation.
        const token = String(email.data!.manage_url).split("#token=")[1];
        const paid = await guest.post("/store/moduler/subscriptions/link", {
          token,
          action: "pay",
        });
        expect(paid.data.status).toBe("CONFIRMATION_REQUIRED");
        fakeStripe().behaviour.set(subscription.card_id, "card_declined");
        for (const { status } of fakeStripe().intents.values()) expect(status).toBeDefined();
        for (const intent of fakeStripe().intents.values()) {
          if (intent.status === "requires_action") intent.status = "canceled";
        }
        await runtime.renewals.run(on(day, 4));
        await runtime.renewals.run(on(day, 8));
        const [renewal] = await renewals();
        expect(renewal).toMatchObject({ status: "FAILED", attempts: 3, order_id: null });
        const { data } = await shopper.get("/store/moduler/subscriptions");
        expect(data.subscriptions[0].status).toBe("PAUSED");
        expect(await sentEmails("subscription_paused")).toHaveLength(1);
      });

      it("postpones a renewal that is out of stock, without a charge", async () => {
        const { subscription } = await subscribe();
        const day = subscription.next_renewal_on;
        await announce(day);
        await runtime.catalogSync.setStock(new Map([[subscription.variant_id, 0]]));
        const before = fakeStripe().intents.size;
        await runtime.renewals.run(on(day));
        expect(fakeStripe().intents.size).toBe(before);
        expect((await renewals())[0].status).toBe("POSTPONED");
        expect(await sentEmails("subscription_postponed")).toHaveLength(1);
      });

      it("delivers once more, then ends, when the store removes its interval", async () => {
        const { shopper, subscription } = await subscribe();
        const day = subscription.next_renewal_on;
        expect(subscription).toMatchObject({ intervals_days: [30, 60], is_last_delivery: false });
        await offer([60]);
        const read = async () =>
          (await shopper.get("/store/moduler/subscriptions")).data.subscriptions[0];
        expect(await read()).toMatchObject({ intervals_days: [60], is_last_delivery: true });
        const url = `/store/moduler/subscriptions/${subscription.id}`;
        // The other changes do not ask for a new interval.
        expect((await shopper.post(url, { interval_days: 30, quantity: 2 })).status).toBe(200);
        await announce(day);
        expect(await sentEmails("subscription_last_delivery")).toHaveLength(1);
        expect(await sentEmails("subscription_renewal_notice")).toHaveLength(0);
        // The customer was told that it is the last one: a new offer does not extend it.
        await offer([30]);
        await runtime.renewals.run(on(day));
        expect(await renewals()).toMatchObject([{ status: "PAID", order_id: expect.any(String) }]);
        expect(await read()).toMatchObject({ status: "CANCELLED", next_renewal_on: null });
        expect(await sentEmails("subscription_cancelled")).toHaveLength(1);
        expect(await events("subscription.renewed")).toHaveLength(1);
        expect(await events("subscription.cancelled")).toHaveLength(1);
        const before = fakeStripe().intents.size;
        await runtime.renewals.run(on(day, 40));
        expect(fakeStripe().intents.size).toBe(before);
      });

      it("delivers once more, then ends, when the store turns subscriptions off", async () => {
        const { shopper, subscription } = await subscribe();
        const day = subscription.next_renewal_on;
        await runtime.settings.change({ "flags.subscriptions": false }, "user_1");
        runtime = await getRuntime(getContainer());
        const read = async () =>
          (await shopper.get("/store/moduler/subscriptions")).data.subscriptions[0];
        expect(await read()).toMatchObject({ intervals_days: [], is_last_delivery: true });
        await announce(day);
        expect(await sentEmails("subscription_last_delivery")).toHaveLength(1);
        await runtime.renewals.run(on(day));
        expect(await renewals()).toMatchObject([{ status: "PAID" }]);
        expect(await read()).toMatchObject({ status: "CANCELLED" });
        const cart = await shopper.cart([]);
        const refused = await shopper.post("/store/moduler/subscriptions/items", {
          cart_id: cart.id,
          variant_id: subscription.variant_id,
          quantity: 1,
          interval_days: 30,
        });
        expect(refused.data.message).toContain("no subscriptions");
      });

      it("continues when its customer chooses an interval still offered", async () => {
        const { shopper, subscription } = await subscribe();
        const day = subscription.next_renewal_on;
        await offer([45]);
        await announce(day);
        const url = `/store/moduler/subscriptions/${subscription.id}`;
        expect((await shopper.post(url, { interval_days: 60 })).status).toBe(400);
        const kept = await shopper.post(url, { interval_days: 45 });
        expect(kept.data.subscription).toMatchObject({ is_last_delivery: false });
        await runtime.renewals.run(on(day));
        const { data } = await shopper.get("/store/moduler/subscriptions");
        expect(data.subscriptions[0]).toMatchObject({
          status: "ACTIVE",
          next_renewal_on: on(day, 45).toISOString().slice(0, 10),
        });
      });

      it("ends after one more delivery when the product is sold once only", async () => {
        const { shopper, subscription } = await subscribe();
        const day = subscription.next_renewal_on;
        await announce(day);
        // After the notice: the announced delivery still goes out.
        await offer([]);
        const refused = await shopper.post("/store/moduler/subscriptions/items", {
          cart_id: (await shopper.cart([])).id,
          variant_id: subscription.variant_id,
          quantity: 1,
          interval_days: 30,
        });
        expect(refused.status).toBe(400);
        await runtime.renewals.run(on(day));
        expect(await renewals()).toMatchObject([{ status: "PAID" }]);
        const { data } = await shopper.get("/store/moduler/subscriptions");
        expect(data.subscriptions[0]).toMatchObject({ status: "CANCELLED" });
      });

      it("lets only its customer change, skip, pause and cancel it", async () => {
        const { shopper, subscription } = await subscribe();
        const url = `/store/moduler/subscriptions/${subscription.id}`;
        const other = await signIn(guest, getContainer(), "other@example.com");
        expect((await other.post(`${url}/cancel`)).status).toBe(404);
        expect((await other.post(url, { quantity: 5 })).status).toBe(404);
        expect((await guest.post(`${url}/cancel`)).status).toBe(401);
        expect((await shopper.post(url, { interval_days: 7 })).status).toBe(400);
        const changed = await shopper.post(url, { interval_days: 60, quantity: 2 });
        expect(changed.data.subscription).toMatchObject({ interval_days: 60, quantity: 2 });
        const skipped = await shopper.post(`${url}/skip`);
        expect(skipped.data.subscription.next_renewal_on > subscription.next_renewal_on).toBe(true);
        expect((await shopper.post(`${url}/pause`)).data.subscription.status).toBe("PAUSED");
        expect((await shopper.post(`${url}/resume`)).data.subscription.status).toBe("ACTIVE");
        expect((await shopper.post(`${url}/cancel`)).data.subscription.status).toBe("CANCELLED");
        expect(await sentEmails("subscription_cancelled")).toHaveLength(1);
        await runtime.renewals.run(on(subscription.next_renewal_on, 365));
        expect((await renewals()).filter((renewal) => renewal.status === "PAID")).toEqual([]);
      });
    });
  },
});
