import { defineServer } from "@modulerjs/config";
import smtp from "./index.ts";
import { SmtpMailer } from "./mailer.ts";

export { type MailTransport, SmtpMailer } from "./mailer.ts";

export default defineServer(smtp, (context) => new SmtpMailer(context));
