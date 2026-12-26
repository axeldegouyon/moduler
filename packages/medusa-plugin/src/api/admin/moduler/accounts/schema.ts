import { z } from "zod";
import { emailText } from "../../../../lib/http";

const name = z.string().trim().max(100);
export const role = z.enum(["OWNER", "MANAGER", "SUPPORT"]);
/** As people write it: digits, spaces and the usual signs. */
export const phone = z
  .string()
  .trim()
  .regex(/^\+?[\d\s().-]{4,30}$/);

export const inviteSchema = z.strictObject({ email: emailText, role, phone: phone.optional() });

export const changeSchema = z
  .strictObject({
    email: emailText,
    role,
    first_name: name.nullable(),
    last_name: name.nullable(),
    phone: phone.nullable(),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0);
