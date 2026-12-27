import type { EmailLayout } from "@modulerjs/config/email";
import { standardEmail } from "./standard.ts";

// For example, with a logo: { logo: { src: "/images/logo.png", width: 160, height: 40 } }
const standard = standardEmail();

/**
 * The design of the emails. Each other file of this folder is one design. One is enough here: a
 * theme that has several chooses one from `email.template`.
 */
const layout: EmailLayout = (email) => standard(email);
export default layout;
