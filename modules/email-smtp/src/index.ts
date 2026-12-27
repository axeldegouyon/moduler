import { defineModule, z } from "@modulerjs/config";

/** Any SMTP server: every email provider has one. */
export const smtp = defineModule({
  family: "email",
  name: "smtp",
  title: "SMTP",
  settings: z.strictObject({
    host: z.string().min(1),
    port: z.number().int().min(1).max(65_535).default(587),
    /** Without a user, the server must accept emails from this address. */
    user: z.string().min(1).optional(),
    /** TLS from the first byte, usually on port 465. Otherwise STARTTLS is required. */
    implicitTls: z.boolean().default(false),
    /** Allows a server without encryption. Only for a test server on the same machine. */
    allowPlainText: z.boolean().default(false),
  }),
  /** Of the user. */
  optionalSecrets: ["password"],
});

export default smtp;
