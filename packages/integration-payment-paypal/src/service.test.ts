import { PaymentActions, PaymentSessionStatus } from "@medusajs/framework/utils";
import { beforeEach, describe, expect, it } from "vitest";
import { PayPalError, toMoney } from "./client.js";
import { PayPalProviderService } from "./service.js";

interface Call {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string;
}

/** A small PayPal that keeps one order and records the calls. */
class FakePayPal {
  calls: Call[] = [];
  status = "CREATED";
  signature = "SUCCESS";
  authorization = "CREATED";
  refund = "COMPLETED";
  /** The tokens PayPal has ended. */
  ended: string[] = [];
  #tokens = 0;
  failure: { status: number; issue: string } | null = null;

  http: typeof fetch = async (url, init) => {
    const { pathname } = new URL(String(url));
    this.calls.push({
      method: init!.method!,
      path: pathname,
      headers: init!.headers as Record<string, string>,
      body: String(init!.body ?? ""),
    });
    if (pathname === "/v1/oauth2/token") {
      if (this.ended.includes("all")) {
        return Response.json({ error: "invalid_client", error_description: "x" }, { status: 401 });
      }
      this.#tokens += 1;
      return Response.json({ access_token: `token-${this.#tokens}`, expires_in: 3600 });
    }
    if (this.ended.includes(this.calls.at(-1)!.headers.authorization!)) {
      return Response.json({ error: "invalid_token" }, { status: 401 });
    }
    if (this.failure) {
      const { status, issue } = this.failure;
      return Response.json({ debug_id: "d1", details: [{ issue }] }, { status });
    }
    if (pathname.endsWith("/verify-webhook-signature")) {
      return Response.json({ verification_status: this.signature });
    }
    if (pathname.endsWith("/authorize")) {
      return Response.json({
        id: "PP1",
        status: "COMPLETED",
        purchase_units: [
          { payments: { authorizations: [{ id: "A1", status: this.authorization }] } },
        ],
      });
    }
    if (pathname.endsWith("/capture")) return Response.json({ id: "C1", status: "COMPLETED" });
    if (pathname.endsWith("/refund")) return Response.json({ id: "R1", status: this.refund });
    if (pathname === "/v2/payments/captures/C1") {
      return Response.json({ amount: { currency_code: "EUR" } });
    }
    if (init!.method === "PATCH") return new Response(null, { status: 204 });
    return Response.json({ id: "PP1", status: this.status });
  };

  last(ending: string): Call {
    return this.calls.findLast((call) => call.path.endsWith(ending))!;
  }
}

const options = {
  clientId: "client",
  clientSecret: "secret",
  environment: "sandbox" as const,
  webhookId: "WH1",
};
const signed = {
  "paypal-auth-algo": "a",
  "paypal-cert-url": "b",
  "paypal-transmission-id": "c",
  "paypal-transmission-sig": "d",
  "paypal-transmission-time": "e",
};

describe("PayPalProviderService", () => {
  let paypal: FakePayPal;
  let provider: PayPalProviderService;
  beforeEach(() => {
    paypal = new FakePayPal();
    provider = new PayPalProviderService({}, options, paypal.http);
  });
  const initiate = () =>
    provider.initiatePayment({
      amount: 54.9,
      currency_code: "eur",
      data: { session_id: "payses_1" },
      context: { idempotency_key: "key-1" },
    });

  it("creates a PayPal order that names the session and no personal data", async () => {
    const created = await initiate();
    expect(created).toMatchObject({ id: "PP1", data: { id: "PP1", session_id: "payses_1" } });
    const call = paypal.last("/orders");
    expect(JSON.parse(call.body)).toEqual({
      intent: "AUTHORIZE",
      purchase_units: [{ custom_id: "payses_1", amount: { currency_code: "EUR", value: "54.90" } }],
    });
    expect(call.headers["paypal-request-id"]).toBe("key-1");
  });

  it("waits for the shopper's approval, then authorizes, captures and refunds", async () => {
    const { data } = await initiate();
    expect((await provider.authorizePayment({ data })).status).toBe(PaymentSessionStatus.PENDING);
    paypal.status = "APPROVED";
    const authorized = await provider.authorizePayment({ data });
    expect(authorized.status).toBe(PaymentSessionStatus.AUTHORIZED);
    const captured = await provider.capturePayment({ data: authorized.data });
    expect(captured.data).toMatchObject({ authorization_id: "A1", capture_id: "C1" });
    await provider.refundPayment({ data: captured.data, amount: 10 });
    expect(JSON.parse(paypal.last("/refund").body).amount.value).toBe("10.00");
  });

  it.each([
    ["DENIED", PaymentSessionStatus.ERROR],
    ["VOIDED", PaymentSessionStatus.CANCELED],
  ])("refuses an authorization that is %s", async (authorization, status) => {
    paypal.status = "APPROVED";
    paypal.authorization = authorization;
    expect((await provider.authorizePayment({ data: { id: "PP1" } })).status).toBe(status);
  });

  it("does not take a refund that failed for one that was made", async () => {
    paypal.refund = "FAILED";
    const refund = provider.refundPayment({ data: { capture_id: "C1" }, amount: 10 });
    await expect(refund).rejects.toThrow("did not make the refund");
  });

  it("asks for a new token when PayPal ends one early, once", async () => {
    await initiate();
    paypal.ended = ["Bearer token-1"];
    await expect(initiate()).resolves.toMatchObject({ id: "PP1" });
    expect(paypal.last("/orders").headers.authorization).toBe("Bearer token-2");
    paypal.ended = ["Bearer token-2", "Bearer token-3"];
    await expect(initiate()).rejects.toMatchObject({ status: 401 });
  });

  it("names the reason when PayPal refuses the credentials", async () => {
    paypal.ended = ["all"];
    await expect(initiate()).rejects.toMatchObject({ issue: "invalid_client" });
  });

  it("captures once, whatever the number of calls", async () => {
    const data = { id: "PP1", authorization_id: "A1" };
    const first = await provider.capturePayment({ data });
    await provider.capturePayment({ data });
    await provider.capturePayment({ data: first.data });
    const keys = paypal.calls
      .filter((call) => call.path.endsWith("/capture"))
      .map((call) => call.headers["paypal-request-id"]);
    expect(keys).toEqual(["capture-A1", "capture-A1"]);
  });

  it("voids an authorization, even one that is already void", async () => {
    const data = { id: "PP1", authorization_id: "A1" };
    await provider.cancelPayment({ data });
    expect(paypal.last("/void")).toBeDefined();
    paypal.failure = { status: 422, issue: "PREVIOUSLY_VOIDED" };
    await expect(provider.cancelPayment({ data })).resolves.toBeDefined();
    paypal.failure = { status: 500, issue: "INTERNAL" };
    await expect(provider.cancelPayment({ data })).rejects.toBeInstanceOf(PayPalError);
  });

  it("updates the amount when the cart changes", async () => {
    await provider.updatePayment({ data: { id: "PP1" }, amount: 60, currency_code: "eur" });
    expect(JSON.parse(paypal.last("/orders/PP1").body)[0].value.value).toBe("60.00");
  });

  describe("webhooks", () => {
    const receive = (event: object, headers: object = signed) =>
      provider.getWebhookActionAndData({
        data: {},
        rawData: Buffer.from(JSON.stringify(event)),
        headers: headers as Record<string, unknown>,
      });

    it.each([
      ["CHECKOUT.ORDER.APPROVED", PaymentActions.AUTHORIZED],
      ["PAYMENT.CAPTURE.DECLINED", PaymentActions.FAILED],
      ["PAYMENT.CAPTURE.DENIED", PaymentActions.FAILED],
    ])("maps %s", async (event_type, action) => {
      const resource = { purchase_units: [{ custom_id: "payses_1", amount: { value: "5.00" } }] };
      expect(await receive({ event_type, resource })).toEqual({
        action,
        data: { session_id: "payses_1", amount: 5 },
      });
    });

    it("ignores an event of another integration", async () => {
      const result = await receive({ event_type: "PAYMENT.CAPTURE.COMPLETED", resource: {} });
      expect(result).toEqual({ action: PaymentActions.NOT_SUPPORTED });
    });

    it("rejects a forged or unsigned webhook", async () => {
      const event = { event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { custom_id: "p" } };
      await expect(receive(event, {})).rejects.toThrow("signature");
      paypal.signature = "FAILURE";
      await expect(receive(event)).rejects.toThrow("signature");
    });
  });

  it("names the option that is missing", () => {
    const check = () => PayPalProviderService.validateOptions({ ...options, webhookId: "" });
    expect(check).toThrow("webhookId");
  });
});

describe("toMoney", () => {
  it.each([
    [10.005, "eur", "10.01"],
    [1200, "huf", "1200"],
  ])("writes %s %s", (amount, currency, value) => {
    expect(Number(toMoney(amount, currency).value)).toBeCloseTo(Number(value), 1);
  });
});

describe("PayPalError", () => {
  it("tells which errors are worth another try", () => {
    const statuses = [0, 409, 429, 503, 422];
    expect(statuses.map((status) => new PayPalError(status, "X").retryable)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
  });
});
