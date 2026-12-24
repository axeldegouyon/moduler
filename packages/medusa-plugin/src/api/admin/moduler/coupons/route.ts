import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { z } from "zod";
import { emailText, parseInput, shortText } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  template_code: shortText,
  email: emailText,
  reason: shortText,
  days: z.number().int().min(1).max(365),
});

/** List the single-use codes issued. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const coupons = await getRuntime(req.scope).affiliates.listIssuedCoupons(
    {},
    { order: { created_at: "DESC" }, take: 200 },
  );
  const promotions = coupons.length
    ? await req.scope
        .resolve(Modules.PROMOTION)
        .listPromotions({ id: coupons.map((coupon) => coupon.promotion_id) }, { take: 200 })
    : [];
  const codes = new Map(promotions.map((promotion) => [promotion.id, promotion.code]));
  res.json({
    coupons: coupons.map((coupon) => ({ ...coupon, code: codes.get(coupon.promotion_id) ?? null })),
  });
}

/** Issue a single-use code to one email. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { template_code, email, reason, days } = parseInput(schema, req.body);
  const code = await getRuntime(req.scope).coupons.issueSingleUse(
    template_code,
    email,
    reason,
    days,
  );
  res.status(201).json({ code });
}
