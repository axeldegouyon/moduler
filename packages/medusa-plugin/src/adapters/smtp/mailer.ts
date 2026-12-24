import type { AdapterContext, TransactionalMailer, TransactionalMessage } from "@moduler/config";
import { createTransport } from "nodemailer";
import type { CustomEmailCopies } from "../../services/notifications/default-emails";
import { renderMessage } from "./render";

const TIMEOUT_MS = 10_000;

/** The part of an SMTP client the adapter uses. */
export interface MailTransport {
  sendMail(message: {
    messageId: string;
    from: { name: string; address: string };
    to: string;
    replyTo: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<unknown>;
}

/** Sends transactional emails through any SMTP server, with Moduler's own templates. */
export class SmtpMailer implements TransactionalMailer {
  /**
   * @param context The store config and its secrets.
   * @param copies The store's own words, by language; they replace the default ones.
   * @param transport The SMTP client.
   */
  constructor(
    private readonly context: AdapterContext,
    private readonly copies?: CustomEmailCopies,
    private readonly transport: MailTransport = createSmtpTransport(context),
  ) {}

  /** @inheritdoc */
  async send(message: TransactionalMessage): Promise<void> {
    const { identity, email } = this.context.config;
    const from = email.fromAddress ?? identity.supportEmail;
    const { replyTo, ...content } = renderMessage(message, identity, this.copies);
    await this.transport.sendMail({
      ...content,
      messageId: `<${message.messageId}@${from.split("@")[1]}>`,
      from: { name: identity.name, address: from },
      to: message.to,
      replyTo: replyTo ?? identity.supportEmail,
    });
  }
}

/**
 * Connect to the store's SMTP server.
 *
 * @param context The store config and its secrets.
 * @returns The client; it connects at the first email.
 * @throws {Error} If the config has no server.
 */
function createSmtpTransport({ config, env }: AdapterContext): MailTransport {
  const { smtp } = config.email;
  if (!smtp) throw new Error("Set email.smtp in the store config first");
  return createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.implicitTls,
    requireTLS: !smtp.implicitTls && !smtp.allowPlainText,
    ...(smtp.user && { auth: { user: smtp.user, pass: env[smtp.passwordEnv] } }),
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
    // Nothing in an email may make the server read a file or an address.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
