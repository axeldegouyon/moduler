import type {
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types";
import { AbstractNotificationProviderService } from "@medusajs/framework/utils";
import { DittofeedClient, type DittofeedOptions } from "../../adapters/dittofeed";
import { stableUuid } from "../../lib/subject";

/** Sends Medusa's email notifications as transactional events of the store's Dittofeed. */
export default class DittofeedNotificationProvider extends AbstractNotificationProviderService {
  static override identifier = "dittofeed";
  readonly #client: DittofeedClient;

  /** @param _cradle The notification module's container. @param options Address and keys. */
  constructor(_cradle: object, options: DittofeedOptions) {
    super();
    this.#client = new DittofeedClient(options);
  }

  /** @inheritdoc */
  override async send(
    notification: ProviderSendNotificationDTO,
  ): Promise<ProviderSendNotificationResultsDTO> {
    const { message_key, locale, ...data } = (notification.data ?? {}) as Record<string, unknown>;
    const messageId = stableUuid(`email:${String(message_key ?? crypto.randomUUID())}`);
    await this.#client.send({
      messageId,
      template: notification.template,
      to: notification.to,
      locale: locale as string | undefined,
      data,
    });
    return { id: messageId };
  }
}
