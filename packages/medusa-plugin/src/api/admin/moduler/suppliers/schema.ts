import { countryCodeSchema } from "@modulerjs/config";
import { z } from "zod";
import { shortText } from "../../../../lib/http";

/** What an operator types in about a supplier. The connector checks the settings. */
export const supplierSchema = z.strictObject({
  name: shortText,
  ship_from_country: countryCodeSchema,
  settings: z.record(z.string().max(64), z.unknown()).default({}),
});
