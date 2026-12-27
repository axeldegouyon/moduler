import {
  type ContextOf,
  type TransactionalMailer,
  type TransactionalMessage,
} from "@modulerjs/config";
import { createTransport } from "nodemailer";
import type smtp from "./index.ts";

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
    attachments?: { filename: string; contentType: string; content: Buffer }[];
  }): Promise<unknown>;
}

/** Sends transactional emails through any SMTP settings. */
export class SmtpMailer implements TransactionalMailer {
  private readonly transport: MailTransport;

  /**
   * @param context The server and its password.
   * @param transport The SMTP client.
   */
  constructor(
    context: ContextOf<typeof smtp>,
    transport: MailTransport = createSmtpTransport(context),
  ) {
    this.transport = transport;
  }

  /** @inheritdoc */
  async send(message: TransactionalMessage): Promise<void> {
    const { messageId, from, to, replyTo, subject, html, text, attachments } = message;
    await this.transport.sendMail({
      messageId: `<${messageId}@${from.address.split("@")[1]}>`,
      from,
      to,
      replyTo,
      subject,
      html,
      text,
      ...(attachments?.length && {
        attachments: attachments.map(({ content, ...attachment }) => ({
          ...attachment,
          content: Buffer.from(content, "base64"),
        })),
      }),
    });
  }
}

/**
 * Connect to the store's SMTP settings.
 *
 * @param context The server and its password.
 * @returns The client; it connects at the first email.
 */
function createSmtpTransport({ settings, secrets }: ContextOf<typeof smtp>): MailTransport {
  return createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.implicitTls,
    requireTLS: !settings.implicitTls && !settings.allowPlainText,
    ...(settings.user && { auth: { user: settings.user, pass: secrets.password } }),
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
    // Nothing in an email may make the server read a file or an address.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
