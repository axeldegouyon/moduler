import type { EmailLayout } from "@modulerjs/config/email";
import type { EmailDesignOptions } from "./options.ts";
import { standardEmail } from "./standard.ts";

export type { EmailColors, EmailDesignOptions } from "./options.ts";

/**
 * Build the design of the emails. Each other file of this folder is one design.
 *
 * @param options The logo, the colours and the font of the store.
 * @returns The design, for `modulerMedusaConfig`.
 */
export function emailLayout(options: EmailDesignOptions = {}): EmailLayout {
  const standard = standardEmail(options);
  // One design is enough here. A theme that has several chooses one from `email.template`.
  return (email) => standard(email);
}
