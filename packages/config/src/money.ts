import { z } from "zod";

/** ISO 4217 currency code in the lower case Medusa uses. */
export const currencyCodeSchema = z
  .string()
  .regex(/^[a-z]{3}$/, "must be a lower-case ISO 4217 code, e.g. eur");

/** ISO 3166-1 alpha-2 country code in the lower case Medusa uses. */
export const countryCodeSchema = z
  .string()
  .regex(/^[a-z]{2}$/, "must be a lower-case ISO 3166-1 alpha-2 code, e.g. fr");

/** BCP 47 locale limited to language and optional region. */
export const localeSchema = z
  .string()
  .regex(/^[a-z]{2}(-[A-Z]{2})?$/, "must be a locale such as fr or fr-BE");
