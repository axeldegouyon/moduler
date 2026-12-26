import type {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types";
import {
  AbstractPaymentProvider,
  MedusaError,
  PaymentActions,
  PaymentSessionStatus,
} from "@medusajs/framework/utils";
import { PayPalClient, type PayPalCredentials, PayPalError, toMoney } from "./client.js";

export interface PayPalOptions extends PayPalCredentials {
  /** Id of the webhook that points to this store. */
  webhookId: string;
}

/** What Medusa keeps of a PayPal payment: ids only. */
interface PaymentData extends Record<string, unknown> {
  id?: string;
  session_id?: string;
  authorization_id?: string;
  capture_id?: string;
}

interface PayPalOrder {
  id: string;
  status: "CREATED" | "SAVED" | "APPROVED" | "VOIDED" | "COMPLETED" | "PAYER_ACTION_REQUIRED";
  purchase_units?: {
    custom_id?: string;
    payments?: { authorizations?: { id: string; status: string }[]; captures?: { id: string }[] };
  }[];
}

const STATUSES: Record<PayPalOrder["status"], PaymentSessionStatus> = {
  CREATED: PaymentSessionStatus.PENDING,
  SAVED: PaymentSessionStatus.PENDING,
  PAYER_ACTION_REQUIRED: PaymentSessionStatus.REQUIRES_MORE,
  APPROVED: PaymentSessionStatus.REQUIRES_MORE,
  COMPLETED: PaymentSessionStatus.AUTHORIZED,
  VOIDED: PaymentSessionStatus.CANCELED,
};

/**
 * Read the state of a payment. The order only tells that it was authorized once: the
 * authorization can be refused or void since then.
 *
 * @param order The order at PayPal.
 * @returns Medusa's status.
 */
function statusOf(order: PayPalOrder): PaymentSessionStatus {
  const authorization = order.purchase_units?.[0]?.payments?.authorizations?.[0];
  if (!authorization) return STATUSES[order.status];
  switch (authorization.status) {
    case "DENIED":
      return PaymentSessionStatus.ERROR;
    case "VOIDED":
      return PaymentSessionStatus.CANCELED;
    default:
      return PaymentSessionStatus.AUTHORIZED;
  }
}

/**
 * PayPal payments through the Orders API. The shopper approves the PayPal order in the
 * browser, Medusa authorizes it with the cart, and the store captures it with the order.
 */
export class PayPalProviderService extends AbstractPaymentProvider<PayPalOptions> {
  static override identifier = "paypal";
  readonly #client: PayPalClient;
  readonly #webhookId: string;

  /**
   * @param cradle The payment module's container.
   * @param options The store's PayPal app.
   * @param http The HTTP client.
   */
  constructor(cradle: Record<string, unknown>, options: PayPalOptions, http?: typeof fetch) {
    super(cradle, options);
    this.#client = new PayPalClient(options, http);
    this.#webhookId = options.webhookId;
  }

  /**
   * Check the options at boot.
   *
   * @param options The options of the provider.
   * @throws {MedusaError} If one is missing; the message names it.
   */
  static override validateOptions(options: Record<string, unknown>): void {
    for (const key of ["clientId", "clientSecret", "environment", "webhookId"]) {
      if (!options[key]) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, `PayPal: option ${key} is required`);
      }
    }
  }

  /** @inheritdoc */
  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const sessionId = input.data?.session_id as string | undefined;
    const order = await this.#client.request<PayPalOrder>(
      "POST",
      "/v2/checkout/orders",
      {
        intent: "AUTHORIZE",
        purchase_units: [
          {
            custom_id: sessionId,
            amount: toMoney(Number(input.amount), input.currency_code),
          },
        ],
      },
      input.context?.idempotency_key,
    );
    return {
      id: order.id,
      status: STATUSES[order.status],
      data: { id: order.id, session_id: sessionId },
    };
  }

  /** @inheritdoc */
  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const data = input.data as PaymentData;
    let order = await this.#order(data);
    if (order.status === "APPROVED") {
      order = await this.#client.request<PayPalOrder>(
        "POST",
        `/v2/checkout/orders/${order.id}/authorize`,
        {},
        `authorize-${order.id}`,
      );
    }
    const authorization = order.purchase_units?.[0]?.payments?.authorizations?.[0];
    const status = statusOf(order);
    if (!authorization || status !== PaymentSessionStatus.AUTHORIZED) return { status, data };
    return {
      status,
      data: { ...data, authorization_id: authorization.id },
    };
  }

  /** @inheritdoc */
  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    const data = input.data as PaymentData;
    if (data.capture_id) return { data };
    const authorizationId = required(data.authorization_id, "authorization");
    const capture = await this.#client.request<{ id: string; status: string }>(
      "POST",
      `/v2/payments/authorizations/${authorizationId}/capture`,
      { final_capture: true },
      `capture-${authorizationId}`,
    );
    if (capture.status === "DECLINED" || capture.status === "FAILED") {
      throw new MedusaError(MedusaError.Types.PAYMENT_AUTHORIZATION_ERROR, "PayPal declined");
    }
    return { data: { ...data, capture_id: capture.id } };
  }

  /** @inheritdoc */
  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const data = input.data as PaymentData;
    const captureId = required(data.capture_id, "capture");
    const { amount } = await this.#client.request<{ amount: { currency_code: string } }>(
      "GET",
      `/v2/payments/captures/${captureId}`,
    );
    const refund = await this.#client.request<{ status?: string }>(
      "POST",
      `/v2/payments/captures/${captureId}/refund`,
      { amount: toMoney(Number(input.amount), amount.currency_code) },
      input.context?.idempotency_key,
    );
    if (refund.status === "FAILED" || refund.status === "CANCELLED") {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "PayPal did not make the refund");
    }
    return { data };
  }

  /** @inheritdoc */
  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    const data = input.data as PaymentData;
    if (!data.authorization_id || data.capture_id) return { data };
    try {
      await this.#client.request(
        "POST",
        `/v2/payments/authorizations/${data.authorization_id}/void`,
        {},
        `void-${data.authorization_id}`,
      );
    } catch (error) {
      const settled = ["AUTHORIZATION_VOIDED", "PREVIOUSLY_VOIDED", "AUTHORIZATION_EXPIRED"];
      if (!(error instanceof PayPalError) || !settled.includes(error.issue)) throw error;
    }
    return { data };
  }

  /** @inheritdoc */
  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    // An order that is never approved expires by itself at PayPal.
    return this.cancelPayment(input);
  }

  /** @inheritdoc */
  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const data = input.data as PaymentData;
    await this.#client.request("PATCH", `/v2/checkout/orders/${required(data.id, "order")}`, [
      {
        op: "replace",
        path: "/purchase_units/@reference_id=='default'/amount",
        value: toMoney(Number(input.amount), input.currency_code),
      },
    ]);
    return { data };
  }

  /** @inheritdoc */
  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    const order = await this.#order(input.data as PaymentData);
    return { data: { ...input.data, id: order.id, status: order.status } };
  }

  /** @inheritdoc */
  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const data = input.data as PaymentData;
    if (data.capture_id) return { status: PaymentSessionStatus.CAPTURED };
    return { status: statusOf(await this.#order(data)) };
  }

  /** @inheritdoc */
  async getWebhookActionAndData(
    payload: ProviderWebhookPayload["payload"],
  ): Promise<WebhookActionResult> {
    const rawBody = payload.rawData.toString();
    if (!(await this.#client.verifyWebhook(this.#webhookId, rawBody, payload.headers))) {
      throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "PayPal: invalid webhook signature");
    }
    const event = JSON.parse(rawBody) as {
      event_type: string;
      resource: {
        custom_id?: string;
        amount?: { value: string };
        purchase_units?: { custom_id?: string; amount?: { value: string } }[];
      };
    };
    const unit = event.resource.purchase_units?.[0] ?? event.resource;
    const actions: Partial<Record<string, PaymentActions>> = {
      "CHECKOUT.ORDER.APPROVED": PaymentActions.AUTHORIZED,
      "PAYMENT.AUTHORIZATION.CREATED": PaymentActions.AUTHORIZED,
      "PAYMENT.CAPTURE.COMPLETED": PaymentActions.SUCCESSFUL,
      "PAYMENT.CAPTURE.DECLINED": PaymentActions.FAILED,
      // The name of the same event for the first version of PayPal's payments.
      "PAYMENT.CAPTURE.DENIED": PaymentActions.FAILED,
    };
    const action = actions[event.event_type];
    if (!action || !unit.custom_id) return { action: PaymentActions.NOT_SUPPORTED };
    return {
      action,
      data: { session_id: unit.custom_id, amount: Number(unit.amount?.value ?? 0) },
    };
  }

  /** @param data A payment. @returns Its order at PayPal. */
  #order(data: PaymentData): Promise<PayPalOrder> {
    return this.#client.request("GET", `/v2/checkout/orders/${required(data.id, "order")}`);
  }
}

/**
 * Read an id that an earlier step must have stored.
 *
 * @param id The id.
 * @param name What it identifies.
 * @returns The id.
 * @throws {MedusaError} If it is missing.
 */
function required(id: string | undefined, name: string): string {
  if (id) return id;
  throw new MedusaError(MedusaError.Types.INVALID_DATA, `PayPal: the payment has no ${name}`);
}
