import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../runtime";

/** Describe the active supplier, its methods and the mapped products. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { supply, gateways, config } = getRuntime(req.scope);
  const { adapterKey } = config.supplier;
  const [supplier] = await supply.listSuppliers(
    { adapter_key: adapterKey },
    { relations: ["products", "shipping_methods", "shipping_methods.rates"] },
  );
  res.json({
    supplier: supplier ?? null,
    capabilities: gateways.forKey(adapterKey).capabilities(),
  });
}
