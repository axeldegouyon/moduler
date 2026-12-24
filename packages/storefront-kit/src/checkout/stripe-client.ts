import type { Stripe } from "@stripe/stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";

const clients = new Map<string, Promise<Stripe | null>>();

/**
 * Load Stripe's script, once per key.
 *
 * @param publishableKey The store's publishable key.
 * @returns Stripe's client.
 */
export function stripeClient(publishableKey: string): Promise<Stripe | null> {
  let client = clients.get(publishableKey);
  if (!client) {
    client = loadStripe(publishableKey);
    clients.set(publishableKey, client);
  }
  return client;
}
