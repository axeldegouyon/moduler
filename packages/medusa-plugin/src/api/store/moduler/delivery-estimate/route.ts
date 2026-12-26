import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { countryCodeSchema } from "@modulerjs/config";
import { z } from "zod";
import { idText, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.object({
  country: countryCodeSchema,
  variant_id: z.union([idText, z.array(idText).min(1).max(50)]),
  total: z.coerce.number().nonnegative().default(0),
});

/** Tell when an order placed today would arrive, before checkout. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { country, variant_id, total } = parseInput(schema, req.query);
  const { config, quotes } = await getRuntime(req.scope);
  const region = config.regions.find((candidate) => candidate.countries.includes(country));
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "variant",
    fields: ["id", "weight"],
    filters: { id: variant_id },
  });
  const weights = data as unknown as { weight: number | null }[];
  const methods =
    region && weights.length > 0
      ? await quotes.availableMethods({
          countryCode: country,
          currencyCode: region.currency,
          weightG: weights.reduce((sum, { weight }) => sum + (weight ?? 0), 0),
          total,
        })
      : [];
  res.json({
    methods: methods.map((method) => ({
      code: method.methodCode,
      name: method.name,
      price: method.price,
      currency_code: method.currencyCode,
      from: method.estimate.from,
      to: method.estimate.to,
    })),
  });
}
