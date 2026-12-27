import type { EmailOptions } from "@modulerjs/medusa-plugin/services/emails/email-composer";
import { emailLayout } from "@modulerjs/theme/default/email";

/**
 * How the emails of the store look. Their words are in the admin, under Moduler, Emails.
 *
 * `emailLayout` takes a logo, colours and a font. For another design, write an `EmailLayout` of
 * `@modulerjs/config/email`.
 */
export const emails: EmailOptions = {
  // For example: emailLayout({ logo: { src: "/images/logo.png", width: 160, height: 40 } })
  layout: emailLayout(),
};
