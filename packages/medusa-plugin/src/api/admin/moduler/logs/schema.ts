import { z } from "zod";

/** What the admin may ask of a log. The dates are days, the last one included. */
export function searchSchema<Outcome extends string>(outcomes: readonly Outcome[]) {
  return z
    .object({
      text: z.string().trim().max(200).optional(),
      outcome: z.enum(outcomes as [Outcome, ...Outcome[]]).optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).default(0),
    })
    .transform(({ from, to, ...rest }) => ({
      ...rest,
      ...(from && { from: new Date(from) }),
      ...(to && { to: new Date(new Date(to).getTime() + 86_400_000) }),
    }));
}
