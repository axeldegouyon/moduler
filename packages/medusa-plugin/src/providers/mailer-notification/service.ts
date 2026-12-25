import type {
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types";
import { AbstractNotificationProviderService } from "@medusajs/framework/utils";
import type { EmailTemplate, TransactionalMailer } from "@modulerjs/config";
import { stableUuid } from "../../lib/subject";

export interface MailerNotificationOptions {
  /** Builds the mailer when the application starts, not when its config is read. */
  createMailer: () => TransactionalMailer;
}

/** Sends Medusa's email notifications through the mailer the store chose. */
export default class MailerNotificationProvider extends AbstractNotificationProviderService {
  static override identifier = "mailer";
  readonly #mailer: TransactionalMailer;

  /** @param _cradle The notification module's container. @param options How to get the mailer. */
  constructor(_cradle: object, options: MailerNotificationOptions) {
    super();
    this.#mailer = options.createMailer();
  }

  /** @inheritdoc */
  override async send(
    notification: ProviderSendNotificationDTO,
  ): Promise<ProviderSendNotificationResultsDTO> {
    const { message_key, locale, ...data } = (notification.data ?? {}) as Record<string, unknown>;
    const messageId = stableUuid(`email:${String(message_key ?? crypto.randomUUID())}`);
    await this.#mailer.send({
      messageId,
      template: notification.template as EmailTemplate,
      to: notification.to,
      locale: String(locale ?? "en"),
      data,
    });
    return { id: messageId };
  }
}
