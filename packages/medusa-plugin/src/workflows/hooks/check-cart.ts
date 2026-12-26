import { completeCartWorkflow, updateCartPromotionsWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { getRuntime } from "../../runtime";

updateCartPromotionsWorkflow.hooks.validate(async ({ input, cart }) => {
  const { promo_codes: codes = [], action } = input as { promo_codes?: string[]; action?: string };
  if (action === "remove") return;
  const kept =
    action === "replace"
      ? []
      : ((cart as { promotions?: ({ code: string; is_automatic?: boolean } | null)[] })
          .promotions ?? []);
  const all = new Set([
    ...codes,
    ...kept.flatMap((promotion) => (promotion && !promotion.is_automatic ? [promotion.code] : [])),
  ]);
  if (all.size > 1) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Only one code per order");
  }
});

completeCartWorkflow.hooks.validate(async ({ cart }, { container }) => {
  const { id } = cart as { id: string };
  await assertOwnCodes(container, id);
  await (await getRuntime(container)).subscriptions.assertCartReady(id);
});

/**
 * Refuse an order that uses a single-use code issued to someone else.
 *
 * @param container Medusa's container.
 * @param cartId The cart being completed.
 * @throws {MedusaError} If the code belongs to another email.
 */
async function assertOwnCodes(container: MedusaContainer, cartId: string): Promise<void> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    fields: ["email", "promotions.id"],
    filters: { id: cartId },
  });
  const [cart] = data as unknown as {
    email: string | null;
    promotions?: ({ id: string } | null)[];
  }[];
  const ids = (cart?.promotions ?? []).flatMap((promotion) => (promotion ? [promotion.id] : []));
  if (!(await (await getRuntime(container)).cartCodes.isAllowedFor(ids, cart?.email ?? null))) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This code was issued to another email");
  }
}
