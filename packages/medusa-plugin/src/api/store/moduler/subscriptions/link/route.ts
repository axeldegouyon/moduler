import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { describeOrder } from "../../../../../lib/order-reference";
import { z } from "zod";
import { localeOf, parseInput, tokenText } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({
  token: tokenText,
  action: z.enum(["view", "skip", "cancel", "pay"]),
});

/** Act on a subscription from the signed link of an email, after the customer confirms. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { token, action } = parseInput(schema, req.body);
  const { subscriptions, renewals, links, subscriptionStore } = await getRuntime(req.scope);
  const id = links.verify("subscription", token);
  const [subscription] = id ? await subscriptionStore.listSubscriptions({ id }) : [];
  if (!subscription) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This link is not valid any more");
  }
  if (action === "pay") {
    const result = await renewals.payNow(subscription);
    res.json(
      result.status === "PAID"
        ? { status: "PAID", order: await describeOrder(req.scope, result.orderId) }
        : { status: result.status, client_secret: result.clientSecret },
    );
    return;
  }
  if (action !== "view") await subscriptions[action](subscription);
  const updated = await subscriptionStore.retrieveSubscription(subscription.id);
  res.json({ subscription: await subscriptions.describe(updated, localeOf(req)) });
}
