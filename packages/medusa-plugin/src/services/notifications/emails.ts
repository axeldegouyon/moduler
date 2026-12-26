import type { INotificationModuleService, MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import type { EmailAttachment, EmailTemplate } from "@modulerjs/config";

const PAGE = 500;

export interface Email {
  template: EmailTemplate;
  to: string;
  locale: string;
  /** Sending the same key again does nothing. */
  idempotencyKey: string;
  data: Record<string, unknown>;
  attachments?: EmailAttachment[];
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
      // In lower case, so that a person's request finds every email sent to them.
      to: email.to.trim().toLowerCase(),
      channel: "email",
      template: email.template,
      idempotency_key: email.idempotencyKey,
      data: { ...email.data, locale: email.locale, message_key: email.idempotencyKey },
      // Medusa hands the files to the provider, and keeps no copy of them.
      ...(email.attachments?.length && {
        attachments: email.attachments.map(({ contentType, ...file }) => ({
          ...file,
          content_type: contentType,
        })),
      }),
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
