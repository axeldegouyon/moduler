const {
  AbstractPaymentProvider,
  ModuleProvider,
  Modules,
  PaymentActions,
  PaymentSessionStatus,
} = require("@medusajs/framework/utils");

/** Shared with the tests, which read the payments and change how the bank answers. */
const state = (globalThis.fakeStripe ??= {
  intents: new Map(),
  cards: new Map(),
  behaviour: new Map(),
});
let sequence = 0;
const nextId = (prefix) => `${prefix}_${++sequence}`;

const STATUS = {
  requires_payment_method: PaymentSessionStatus.PENDING,
  requires_action: PaymentSessionStatus.REQUIRES_MORE,
  requires_capture: PaymentSessionStatus.AUTHORIZED,
  succeeded: PaymentSessionStatus.CAPTURED,
  canceled: PaymentSessionStatus.CANCELED,
};

/** Behaves like Medusa's Stripe provider, without the network. */
class FakeStripeProvider extends AbstractPaymentProvider {
  static identifier = "stripe";

  answer(intent) {
    const failed = intent.last_payment_error;
    return {
      id: intent.id,
      status: failed ? PaymentSessionStatus.ERROR : STATUS[intent.status],
      data: { ...intent },
    };
  }

  async createAccountHolder({ context }) {
    if (context.account_holder) return { id: context.account_holder.external_id };
    const id = `cus_${context.customer.id}`;
    return { id, data: { id } };
  }

  async initiatePayment({ amount, currency_code, data, context }) {
    const intent = {
      id: nextId("pi"),
      amount: Number(amount),
      currency: currency_code,
      customer: context?.account_holder?.data?.id ?? null,
      status: "requires_payment_method",
      setup_future_usage: data.setup_future_usage ?? null,
      payment_method: data.payment_method ?? null,
      metadata: { session_id: data.session_id },
    };
    intent.client_secret = `${intent.id}_secret`;
    // A checkout confirms in the browser; here a new card is confirmed at once.
    if (data.setup_future_usage && !data.confirm) {
      const card = { id: nextId("pm"), customer: intent.customer };
      state.cards.set(card.id, card);
      Object.assign(intent, { payment_method: card.id, status: "requires_capture" });
    } else if (data.confirm) {
      const behaviour = state.behaviour.get(data.payment_method);
      if (behaviour === "requires_action" && !data.off_session) intent.status = "requires_action";
      else if (behaviour) {
        intent.last_payment_error = {
          code: behaviour === "requires_action" ? "authentication_required" : behaviour,
        };
      } else intent.status = "requires_capture";
    }
    state.intents.set(intent.id, intent);
    return this.answer(intent);
  }

  async authorizePayment({ data }) {
    return this.answer(state.intents.get(data.id));
  }

  async getPaymentStatus({ data }) {
    return this.answer(state.intents.get(data.id));
  }

  async retrievePayment({ data }) {
    return { data: state.intents.get(data.id) };
  }

  async updatePayment({ data, amount }) {
    state.intents.get(data.id).amount = Number(amount);
    return this.answer(state.intents.get(data.id));
  }

  async capturePayment({ data }) {
    state.intents.get(data.id).status = "succeeded";
    return { data: { ...state.intents.get(data.id) } };
  }

  async cancelPayment({ data }) {
    const intent = state.intents.get(data.id);
    if (intent) intent.status = "canceled";
    return { data };
  }

  deletePayment(input) {
    return this.cancelPayment(input);
  }

  async refundPayment({ data }) {
    return { data };
  }

  async listPaymentMethods({ context }) {
    const customer = context?.account_holder?.data?.id;
    return [...state.cards.values()]
      .filter((card) => card.customer === customer)
      .map(({ id }) => ({
        id,
        data: { id, card: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030 } },
      }));
  }

  async deletePaymentMethod({ data }) {
    state.cards.delete(data.id);
    return {};
  }

  async getWebhookActionAndData() {
    return { action: PaymentActions.NOT_SUPPORTED };
  }
}

module.exports = ModuleProvider(Modules.PAYMENT, { services: [FakeStripeProvider] });
