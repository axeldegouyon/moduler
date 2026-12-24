import { randomBytes } from "node:crypto";
import { createPromotionsWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer, PromotionDTO } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import type AffiliatesModuleService from "../../modules/affiliates/service";

const CODE_BYTES = 5;

/** Issues single-use codes from a template promotion made in the admin. */
export class CouponIssuer {
  /** @param container Medusa's container. @param coupons Where issued codes are recorded. */
  constructor(
    private readonly container: MedusaContainer,
    private readonly coupons: AffiliatesModuleService,
  ) {}

  /**
   * Issue a code for one person.
   *
   * @param templateCode The code of the template promotion.
   * @param email Who can use the new code.
   * @param reason Why it is issued.
   * @param days How long it is valid.
   * @returns The new code.
   * @throws {MedusaError} If the template does not exist.
   */
  async issueSingleUse(
    templateCode: string,
    email: string,
    reason: string,
    days: number,
  ): Promise<string> {
    const [template] = await this.container.resolve(Modules.PROMOTION).listPromotions(
      { code: templateCode },
      {
        relations: [
          "application_method",
          "application_method.target_rules",
          "application_method.target_rules.values",
          "rules",
          "rules.values",
        ],
      },
    );
    if (!template) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, `No promotion ${templateCode}`);
    }
    const code = `${templateCode}-${randomBytes(CODE_BYTES).toString("hex").toUpperCase()}`;
    const expiresAt = new Date(Date.now() + days * 86_400_000);
    const { result } = await createPromotionsWorkflow(this.container).run({
      input: { promotionsData: [copyOf(template, code, expiresAt)] },
    });
    await this.coupons.createIssuedCoupons({
      promotion_id: result[0].id,
      recipient_email: email.trim().toLowerCase(),
      reason,
      expires_at: expiresAt,
    });
    return code;
  }
}

type Rules = PromotionDTO["rules"];

/** @param rules Saved rules. @returns The same rules, ready to be created. */
function copyRules(rules: Rules) {
  return (rules ?? []).map((rule) => ({
    attribute: rule.attribute!,
    operator: rule.operator!,
    values: rule.values.flatMap(({ value }) => (value ? [value] : [])),
  }));
}

/**
 * Copy a promotion as an active single-use code.
 *
 * @param template The template.
 * @param code The new code.
 * @param expiresAt When it stops working.
 * @returns The promotion to create.
 */
function copyOf(template: PromotionDTO, code: string, expiresAt: Date) {
  const method = template.application_method!;
  return {
    code,
    type: template.type!,
    status: "active" as const,
    is_automatic: false,
    is_tax_inclusive: template.is_tax_inclusive,
    limit: 1,
    rules: copyRules(template.rules),
    campaign: {
      name: code,
      campaign_identifier: code,
      ends_at: expiresAt,
    },
    application_method: {
      type: method.type!,
      target_type: method.target_type!,
      allocation: method.allocation,
      value: method.value!,
      currency_code: method.currency_code,
      max_quantity: method.max_quantity,
      target_rules: copyRules(method.target_rules as Rules),
    },
  };
}
