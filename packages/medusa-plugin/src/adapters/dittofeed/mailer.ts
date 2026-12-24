import {
  type AdapterContext,
  EMAIL_TEMPLATES,
  type SetupReport,
  type TransactionalMailer,
  type TransactionalMessage,
} from "@moduler/config";
import { createDittofeedClient, type DittofeedClient } from "./client";
import { createMissingEmails } from "./setup";

/** Sends transactional emails through Dittofeed: each one is an event that starts a journey. */
export class DittofeedMailer implements TransactionalMailer {
  /** @param context The store config and its secrets. @param client The client. */
  constructor(
    private readonly context: AdapterContext,
    private readonly client: DittofeedClient = createDittofeedClient(context),
  ) {}

  /** @inheritdoc */
  async send(message: TransactionalMessage): Promise<void> {
    await this.client.track(message.to, {
      id: message.messageId,
      event: `transactional.${message.template}`,
      properties: { ...message.data, email: message.to, locale: message.locale },
    });
  }

  /** @inheritdoc */
  async setup(): Promise<SetupReport> {
    const created = await createMissingEmails(this.client, this.context, EMAIL_TEMPLATES, {
      // Customers wait for these emails.
      status: "Running",
    });
    return { created, toStart: [] };
  }
}
