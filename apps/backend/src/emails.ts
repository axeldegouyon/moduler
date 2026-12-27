import type { EmailOptions } from "@modulerjs/core/services/emails/email-composer";
import { themeEmailLayout } from "@modulerjs/core/services/emails/theme-layout";
import config from "@store/settings";
import { root } from "./env";

/**
 * How the emails of the store look: `themes/`, in the folder `email` of the theme. Their words
 * are in the admin, under Moduler, Emails.
 */
export const emails: EmailOptions = { layout: themeEmailLayout(root, config.theme) };
