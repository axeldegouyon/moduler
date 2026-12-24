import type { INotificationModuleService, MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

const PAGE = 500;

/** Every transactional email of Moduler; each one is a template in the store's Dittofeed. */
export type EmailTemplate =
  | "order_placed"
  | "order_preparing"
  | "order_shipped"
  | "order_delivered"
  | "order_cancelled"
  | "order_refunded"
  | "withdrawal_acknowledged"
  | "privacy_confirm"
  | "customer_sign_in"
  | "affiliate_sign_in"
  | "affiliate_payout_method_missing"
  | "affiliate_payout_method_changed"
  | "subscription_renewal_notice"
  | "subscription_payment_failed"
  | "subscription_paused"
  | "subscription_postponed"
  | "subscription_cancelled"
  | "contact_message"
  | "operator_alert"
  | "operator_password_reset";

export interface Email {
  template: EmailTemplate;
  to: string;
  locale: string;
  /** Sending the same key again does nothing. */
  idempotencyKey: string;
  data: Record<string, unknown>;
}

/** Sends transactional emails through Medusa's notification module. */
export class Emails {
  /** @param container Medusa's container. */
  constructor(private readonly container: MedusaContainer) {}

  /**
   * Send an email.
   *
   * @param email The email.
   * @throws If the provider refuses it.
   */
  async send(email: Email): Promise<void> {
    await this.container.resolve(Modules.NOTIFICATION).createNotifications({
      to: email.to,
      channel: "email",
      template: email.template,
      idempotency_key: email.idempotencyKey,
      data: { ...email.data, locale: email.locale, message_key: email.idempotencyKey },
    });
  }

  /**
   * Delete the copies Medusa keeps of the emails sent to a person.
   *
   * @param to Their email, in lower case.
   */
  async forget(to: string): Promise<void> {
    await this.remove({ to });
  }

  /**
   * Delete the copies of old emails: they hold addresses, messages and links.
   *
   * @param before Emails sent earlier are deleted.
   */
  async purge(before: Date): Promise<void> {
    await this.remove({ created_at: { $lt: before } });
  }

  /** @param filters The emails to delete. */
  private async remove(filters: object): Promise<void> {
    const service = this.container.resolve(Modules.NOTIFICATION) as INotificationModuleService & {
      // Medusa generates it for every model, and leaves it out of the type.
      deleteNotifications(ids: string[]): Promise<void>;
    };
    for (;;) {
      const page = await service.listNotifications(
        { ...filters, channel: "email" },
        { select: ["id"], take: PAGE },
      );
      if (page.length === 0) return;
      await service.deleteNotifications(page.map(({ id }) => id));
    }
  }
}
