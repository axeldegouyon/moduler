import { randomUUID } from "node:crypto";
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

export interface SandboxPaymentOptions {
  /** What the bank answers to a customer who pays. */
  answer: "accept" | "decline";
}

/** A payment. Medusa keeps it, so that it is still known after a restart. */
interface SandboxPayment extends Record<string, unknown> {
  id: string;
  amount: number;
  status: PaymentSessionStatus;
}

/** Accepts or declines every payment, as its options say, and counts the money it would have. */
export class SandboxPaymentProvider extends AbstractPaymentProvider<SandboxPaymentOptions> {
  static override identifier = "sandbox";
  /** Refuses every request, to see what the store does then. */
  isDown = false;
  /** The money taken and given back since the start; the key makes a repeat count once. */
  readonly movements = new Map<string, number>();
  readonly #answer: SandboxPaymentOptions["answer"];

  /** @param cradle The payment module's container. @param options What the bank answers. */
  constructor(cradle: Record<string, unknown>, options: SandboxPaymentOptions) {
    super(cradle, options);
    this.#answer = options.answer;
  }

  /** @inheritdoc */
  async initiatePayment({ amount }: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const id = `sandbox_${randomUUID()}`;
    return { id, data: this.#change({ id }, PaymentSessionStatus.PENDING, Number(amount)) };
  }

  /** @inheritdoc */
  async authorizePayment({ data }: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const status =
      this.#answer === "accept" ? PaymentSessionStatus.AUTHORIZED : PaymentSessionStatus.ERROR;
    return { status, data: this.#change(data, status) };
  }

  /** @inheritdoc */
  async capturePayment({ data }: CapturePaymentInput): Promise<CapturePaymentOutput> {
    const payment = this.#change(data, PaymentSessionStatus.CAPTURED);
    this.movements.set(`capture:${payment.id}`, payment.amount);
    return { data: payment };
  }

  /** @inheritdoc */
  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const { id, status } = this.#read(input.data);
    if (status !== PaymentSessionStatus.CAPTURED) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Sandbox: nothing was paid");
    }
    const key = input.context?.idempotency_key ?? randomUUID();
    this.movements.set(`refund:${id}:${key}`, -Number(input.amount));
    return { data: input.data };
  }

  /** @inheritdoc */
  async cancelPayment({ data }: CancelPaymentInput): Promise<CancelPaymentOutput> {
    // A payment that was taken is refunded, not cancelled.
    if (this.#read(data).status === PaymentSessionStatus.CAPTURED) return { data };
    return { data: this.#change(data, PaymentSessionStatus.CANCELED) };
  }

  /** @inheritdoc */
  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return this.cancelPayment(input);
  }

  /** @inheritdoc */
  async updatePayment({ data, amount }: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    return { data: this.#change(data, this.#read(data).status, Number(amount)) };
  }

  /** @inheritdoc */
  async retrievePayment({ data }: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    return { data: this.#read(data) };
  }

  /** @inheritdoc */
  async getPaymentStatus({ data }: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    return { status: this.#read(data).status };
  }

  /** @inheritdoc */
  async getWebhookActionAndData(): Promise<WebhookActionResult> {
    return { action: PaymentActions.NOT_SUPPORTED };
  }

  /** @param data What Medusa keeps. @returns The payment. @throws {MedusaError} If it is down. */
  #read(data: Record<string, unknown> | undefined): SandboxPayment {
    if (this.isDown) {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "The payment sandbox is down");
    }
    return data as SandboxPayment;
  }

  /** @returns The payment with its new status, and its new amount when there is one. */
  #change(
    data: Record<string, unknown> | undefined,
    status: PaymentSessionStatus,
    amount = this.#read(data).amount,
  ): SandboxPayment {
    return { ...this.#read(data), status, amount };
  }
}
