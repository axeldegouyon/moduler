import { defineIntegration, secretName, z } from "@modulerjs/config";

/** Any SMTP server. The emails are written by Moduler, in the languages of `@modulerjs/languages`. */
export const smtp = defineIntegration({
  family: "email",
  name: "smtp",
  settings: z.strictObject({
    host: z.string().min(1),
    port: z.number().int().min(1).max(65_535).default(587),
    /** Without a user, the server must accept emails from this address. */
    user: z.string().min(1).optional(),
    /** TLS from the first byte, usually on port 465. Otherwise STARTTLS is required. */
    implicitTls: z.boolean().default(false),
    /** Allows a server without encryption. Only for a test server on the same machine. */
    allowPlainText: z.boolean().default(false),
    passwordEnv: secretName.default("SMTP_PASSWORD"),
  }),
  secrets: ({ user, passwordEnv }) => (user ? [passwordEnv] : []),
});
