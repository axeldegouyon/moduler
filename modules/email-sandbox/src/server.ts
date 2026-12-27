import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  type ContextOf,
  defineServer,
  type TransactionalMailer,
  type TransactionalMessage,
} from "@modulerjs/config";
import emailSandbox from "./index.ts";

/** Writes each email in `emails`, in the folder of the sandbox, and sends nothing. */
export class SandboxMailer implements TransactionalMailer {
  /** What was sent since the start, without the repeats. */
  readonly sent = new Map<string, TransactionalMessage>();
  /** Refuses every email, to see what the store does then. */
  isDown = false;
  readonly #folder: string;

  /** @param context Where the files go. */
  constructor({ settings }: Pick<ContextOf<typeof emailSandbox>, "settings">) {
    this.#folder = join(settings.folder, "emails");
  }

  /** @inheritdoc */
  async send(message: TransactionalMessage): Promise<void> {
    if (this.isDown) throw new Error("The email sandbox is down");
    const { messageId, template, html, text, attachments = [] } = message;
    const name = join(this.#folder, `${template}-${messageId}`);
    await mkdir(this.#folder, { recursive: true });
    // The id is in the name, so an email that is sent again replaces its own file.
    await writeFile(`${name}.html`, html);
    await writeFile(`${name}.txt`, `${headersOf(message)}\n\n${text}\n`);
    for (const { filename, content } of attachments) {
      await writeFile(`${name}-${basename(filename)}`, Buffer.from(content, "base64"));
    }
    this.sent.set(messageId, message);
  }
}

/** @param message An email. @returns Who it goes to and what it is about, as a mailbox shows it. */
function headersOf({ from, to, replyTo, subject }: TransactionalMessage): string {
  return [
    `From: ${from.name} <${from.address}>`,
    `To: ${to}`,
    `Reply-To: ${replyTo}`,
    `Subject: ${subject}`,
  ].join("\n");
}

export default defineServer(emailSandbox, (context) => new SandboxMailer(context));
