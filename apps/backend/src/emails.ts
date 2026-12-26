import type { EmailOptions } from "@modulerjs/core/services/emails/email-composer";
import { emailLayout } from "@store/theme/email";

/**
 * How the emails of the store look. Their words are in the admin, under Moduler, Emails.
 *
 * `emailLayout` takes a logo, colours and a font. The designs are in `themes/`, in the folder
 * `email` of the theme.
 */
export const emails: EmailOptions = {
  // For example: emailLayout({ logo: { src: "/images/logo.png", width: 160, height: 40 } })
  layout: emailLayout(),
};
