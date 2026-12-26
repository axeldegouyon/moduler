import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { getRuntime } from "../../../../../runtime";

/** Give the public code of an affiliate, shown to visitors who refuse trackers. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { affiliates, config } = await getRuntime(req.scope);
  const [affiliate] = config.flags.affiliates
    ? await affiliates.listAffiliates(
        { handle: req.params.handle.toLowerCase(), status: "ACTIVE" },
        { relations: ["promotions"] },
      )
    : [];
  const ids = (affiliate?.promotions ?? []).map((promotion) => promotion.promotion_id);
  const promotions = ids.length
    ? await req.scope.resolve(Modules.PROMOTION).listPromotions({ id: ids })
    : [];
  const active = promotions.find((promotion) => promotion.status === "active");
  res.json({
    affiliate: affiliate ? { name: affiliate.display_name, code: active?.code ?? null } : null,
  });
}
