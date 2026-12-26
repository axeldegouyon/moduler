import { createHmac } from "node:crypto";
import { PayPalError } from "@modulerjs/integration-payment-paypal/server";
import { PayoutRefusedError } from "../../services/payouts/ports";
import { PayPalPayoutsGateway } from "../paypal-payouts";
import { StripeConnectGateway } from "../stripe-connect";

const payout = {
  payoutId: "payout_1",
  idempotencyKey: "key-1",
  amount: 12.5,
  currencyCode: "eur",
  account: "creator@example.com",
};

describe("PayPalPayoutsGateway", () => {
  const request = jest.fn();
  const verifyWebhook = jest.fn();
  const gateway = new PayPalPayoutsGateway({ request, verifyWebhook } as never, "WH-2");
  beforeEach(() => jest.resetAllMocks());
  const item = (transaction_status: string) => ({
    payout_item_id: "I1",
    payout_batch_id: "B1",
    transaction_status,
  });

  it("sends one item per payout, with a key that makes a retry harmless", async () => {
    request.mockResolvedValue({ batch_header: { payout_batch_id: "B1" } });
    expect(await gateway.send(payout)).toEqual({
      providerRef: "B1",
      result: { state: "PENDING" },
    });
    const [, , body, key] = request.mock.calls[0];
    expect(key).toBe("key-1");
    expect(body.sender_batch_header.sender_batch_id).toBe("key-1");
    expect(body.items).toEqual([
      expect.objectContaining({
        receiver: "creator@example.com",
        amount: { currency: "EUR", value: "12.50" },
        sender_item_id: "payout_1",
      }),
    ]);
  });

  it("tells a final refusal from an outage", async () => {
    request.mockRejectedValueOnce(new PayPalError(422, "RECEIVER_UNREGISTERED"));
    await expect(gateway.send(payout)).rejects.toBeInstanceOf(PayoutRefusedError);
    request.mockRejectedValueOnce(new PayPalError(503, "DOWN"));
    await expect(gateway.send(payout)).rejects.toBeInstanceOf(PayPalError);
  });

  it("finds the first batch again when PayPal refuses the same one twice", async () => {
    const link = "https://api-m.paypal.com/v1/payments/payouts/B1";
    request.mockRejectedValueOnce(new PayPalError(400, "USER_BUSINESS_ERROR", null, [link]));
    expect(await gateway.send(payout)).toEqual({ providerRef: "B1", result: { state: "PENDING" } });
    const help = "https://developer.paypal.com/docs/api/payments.payouts-batch/#errors";
    request.mockRejectedValueOnce(new PayPalError(400, "VALIDATION_ERROR", null, [help]));
    await expect(gateway.send(payout)).rejects.toBeInstanceOf(PayoutRefusedError);
  });

  it.each(["DENIED", "CANCELED"])("fails with a batch that is %s", async (batch_status) => {
    request.mockResolvedValue({ batch_header: { payout_batch_id: "B1", batch_status } });
    expect(await gateway.getStatus("B1")).toEqual({ state: "FAILED", reason: batch_status });
  });

  it("reads the webhook of a refused batch", async () => {
    verifyWebhook.mockResolvedValue(true);
    const read = (event_type: string) =>
      gateway.verifyWebhook(
        JSON.stringify({
          id: "WH-E1",
          event_type,
          resource: { batch_header: { payout_batch_id: "B1", batch_status: "DENIED" } },
        }),
        {},
      );
    expect(await read("PAYMENT.PAYOUTSBATCH.DENIED")).toEqual({
      externalEventId: "WH-E1",
      kind: "payout",
      providerRef: "B1",
      result: { state: "FAILED", reason: "DENIED" },
    });
    expect(await read("PAYMENT.PAYOUTSBATCH.SUCCESS")).toMatchObject({ kind: "ignored" });
  });

  it.each([
    ["SUCCESS", { state: "PAID" }],
    ["RETURNED", { state: "FAILED", reason: "RETURNED" }],
    ["ONHOLD", { state: "PENDING" }],
  ])("translates %s", async (status, expected) => {
    request.mockResolvedValue({ items: [item(status)] });
    expect(await gateway.getStatus("B1")).toEqual(expected);
  });

  it("cancels an unclaimed payout before its commissions are owed again", async () => {
    request.mockResolvedValueOnce({ items: [item("UNCLAIMED")] });
    request.mockResolvedValueOnce(item("RETURNED"));
    expect(await gateway.getStatus("B1")).toEqual({ state: "FAILED", reason: "UNCLAIMED" });
    expect(request).toHaveBeenLastCalledWith("POST", "/v1/payments/payouts-item/I1/cancel");
  });

  it("ignores a webhook PayPal did not send", async () => {
    verifyWebhook.mockResolvedValue(false);
    expect(await gateway.verifyWebhook("{}", {})).toBeNull();
  });
});

describe("StripeConnectGateway", () => {
  const http = jest.fn();
  const gateway = new StripeConnectGateway(
    { apiKey: "sk_test_sample", webhookSecret: "whsec_sample" },
    http,
  );
  beforeEach(() => jest.resetAllMocks());
  const answer = (body: object, status = 200) =>
    http.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
  const sent = (index = 0) => ({
    url: http.mock.calls[index][0] as string,
    headers: http.mock.calls[index][1].headers as Record<string, string>,
    form: Object.fromEntries(new URLSearchParams(http.mock.calls[index][1].body)),
  });
  const sign = (body: string, timestamp = Math.floor(Date.now() / 1000)) =>
    `t=${timestamp},v1=${createHmac("sha256", "whsec_sample").update(`${timestamp}.${body}`).digest("hex")}`;

  it("transfers the amount in cents, once", async () => {
    answer({ id: "tr_1" });
    expect(await gateway.send({ ...payout, account: "acct_1" })).toEqual({
      providerRef: "tr_1",
      result: { state: "PAID" },
    });
    expect(sent().headers["idempotency-key"]).toBe("key-1");
    expect(sent().form).toEqual({
      amount: "1250",
      currency: "eur",
      destination: "acct_1",
      "metadata[payout_id]": "payout_1",
    });
  });

  it.each([
    [400, "balance_insufficient", false],
    [500, "api_error", false],
    [400, "account_invalid", true],
  ])("treats %s %s as final: %s", async (status, code, final) => {
    answer({ error: { code } }, status);
    const failure = await gateway.send(payout).catch((error: unknown) => error);
    expect(failure instanceof PayoutRefusedError).toBe(final);
  });

  it("opens Stripe's own onboarding until the account can be paid", async () => {
    answer({ id: "acct_1", payouts_enabled: false });
    answer({ url: "https://connect.stripe.com/setup/1" });
    const affiliate = { id: "aff_1", email: "creator@example.com", account: null };
    expect(await gateway.onboard(affiliate, "https://store.example.com/en/affiliates")).toEqual({
      account: "acct_1",
      ready: false,
      url: "https://connect.stripe.com/setup/1",
    });
    const again = { ...affiliate, account: "acct_1" };
    answer({ id: "acct_1", payouts_enabled: true, capabilities: { transfers: "pending" } });
    answer({ url: "https://connect.stripe.com/setup/2" });
    expect((await gateway.onboard(again, "https://store.example.com")).ready).toBe(false);
    answer({ id: "acct_1", payouts_enabled: true, capabilities: { transfers: "active" } });
    expect(await gateway.onboard(again, "https://store.example.com")).toEqual({
      account: "acct_1",
      ready: true,
      url: null,
    });
  });

  it("reads signed webhooks only, and recent ones", async () => {
    const body = JSON.stringify({
      id: "evt_1",
      type: "transfer.reversed",
      data: { object: { id: "tr_1", reversed: true } },
    });
    expect(await gateway.verifyWebhook(body, { "stripe-signature": sign(body) })).toEqual({
      externalEventId: "evt_1",
      kind: "payout",
      providerRef: "tr_1",
      result: { state: "FAILED", reason: "REVERSED" },
    });
    const partial = body.replace('"reversed":true', '"reversed":false');
    expect(await gateway.verifyWebhook(partial, { "stripe-signature": sign(partial) })).toEqual({
      externalEventId: "evt_1",
      kind: "ignored",
    });
    const old = Math.floor(Date.now() / 1000) - 3600;
    for (const header of [undefined, "t=1", sign("other"), sign(body, old)]) {
      expect(await gateway.verifyWebhook(body, { "stripe-signature": header })).toBeNull();
    }
  });
});
