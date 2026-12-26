import type {
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types";
import { AbstractNotificationProviderService } from "@medusajs/framework/utils";
import {
  type BaseConfig,
  defaultSettings,
  type EmailTemplate,
  type StoreConfig,
  type StoreSettings,
  type TransactionalMailer,
  withSettings,
} from "@modulerjs/config";
import { SETTINGS_MODULE } from "../../modules/settings";
import type SettingsModuleService from "../../modules/settings/service";
import { stableUuid } from "../../lib/subject";

export interface MailerNotificationOptions {
  config: BaseConfig;
  /** Builds the mailer for the current name and addresses of the store. */
  createMailer: (config: StoreConfig) => TransactionalMailer;
}

/** Sends Medusa's email notifications through the mailer the store chose. */
export default class MailerNotificationProvider extends AbstractNotificationProviderService {
  static override identifier = "mailer";
  readonly #settings: SettingsModuleService;
  readonly #options: MailerNotificationOptions;
  #built: { settings: StoreSettings; mailer: TransactionalMailer };

  /**
   * @param cradle The notification module's container, with access to the store's settings.
   * @param options How to get the mailer.
   */
  constructor(
    cradle: { [SETTINGS_MODULE]: SettingsModuleService },
    options: MailerNotificationOptions,
  ) {
    super();
    this.#settings = cradle[SETTINGS_MODULE];
    this.#options = options;
    // A service that is not installed must stop the start, not the first email.
    this.#built = this.#build(defaultSettings());
  }

  /** @inheritdoc */
  override async send(
    notification: ProviderSendNotificationDTO,
  ): Promise<ProviderSendNotificationResultsDTO> {
    const { message_key, locale, ...data } = (notification.data ?? {}) as Record<string, unknown>;
    const messageId = stableUuid(`email:${String(message_key ?? crypto.randomUUID())}`);
    const settings = await this.#settings.current();
    if (settings !== this.#built.settings) this.#built = this.#build(settings);
    await this.#built.mailer.send({
      messageId,
      template: notification.template as EmailTemplate,
      to: notification.to,
      locale: String(locale ?? "en"),
      data,
      ...(notification.attachments?.length && {
        attachments: notification.attachments.map((file) => ({
          filename: file.filename,
          contentType: file.content_type ?? "application/octet-stream",
          content: file.content,
        })),
      }),
    });
    return { id: messageId };
  }

  /** @param settings The settings of the store. @returns The mailer that uses them. */
  #build(settings: StoreSettings) {
    const { config, createMailer } = this.#options;
    return { settings, mailer: createMailer(withSettings(config, settings)) };
  }
}
