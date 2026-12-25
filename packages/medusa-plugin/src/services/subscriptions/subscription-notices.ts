import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { EmailTemplate, StoreConfig } from "@modulerjs/config";
import { moneyText } from "../../lib/money";
import { subjectOf } from "../../lib/subject";
import type { Emails } from "../notifications/emails";
import type { SignedLinks } from "../orders/order-links";
import type { SubscriptionRecord } from "./subscriptions";

/** Writes to customers about their subscriptions. */
export class SubscriptionNotices {
  /** @param container Medusa's container. @param emails Sends. @param links Signs links. @param config The store. */
  constructor(
    private readonly container: MedusaContainer,
    private readonly emails: Pick<Emails, "send">,
    private readonly links: SignedLinks,
    private readonly config: Pick<StoreConfig, "identity" | "defaultLocale" | "links">,
  ) {}

  /**
   * Send an email about a subscription, with the link to change, skip or cancel it.
   *
   * @param template The email.
   * @param subscription The subscription.
   * @param key Makes a repeated call send the email once.
   * @param extra What this email adds.
   */
  async send(
    template: Extract<EmailTemplate, `subscription_${string}`>,
    subscription: SubscriptionRecord,
    key: string,
    extra: Record<string, unknown> & { amount?: number } = {},
  ): Promise<void> {
    const customer = await this.container
      .resolve(Modules.CUSTOMER)
      .retrieveCustomer(subscription.customer_id);
    const locale = (customer.metadata?.locale as string | undefined) ?? this.config.defaultLocale;
    const amount = extra.amount ?? Number(subscription.amount);
    await this.emails.send({
      template,
      to: customer.email,
      locale,
      idempotencyKey: `${template}:${key}`,
      data: {
        store_name: this.config.identity.name,
        first_name: customer.first_name,
        items: [
          {
            title:
              (await this.titlesOf([subscription.variant_id], locale)).get(
                subscription.variant_id,
              ) ?? "",
            quantity: subscription.quantity,
          },
        ],
        amount,
        amount_text: moneyText(amount, subscription.currency_code, locale),
        currency: subscription.currency_code,
        interval_days: subscription.interval_days,
        renewal_on: subscription.next_renewal_on,
        manage_url: this.links.link(
          locale,
          "subscription",
          "subscription",
          subscription.id,
          this.config.links.subscriptionDays,
        ),
        ...extra,
      },
    });
  }

  /**
   * Name products.
   *
   * @param variantIds Variants.
   * @param locale The language of the names.
   * @returns The title of the product of each variant.
   */
  async titlesOf(variantIds: string[], locale: string): Promise<ReadonlyMap<string, string>> {
    if (variantIds.length === 0) return new Map();
    const { data } = await this.container.resolve(ContainerRegistrationKeys.QUERY).graph(
      {
        entity: "variant",
        fields: ["id", "product.id", "product.title"],
        filters: { id: [...new Set(variantIds)] },
      },
      { locale },
    );
    return new Map(data.map((variant) => [variant.id, variant.product?.title ?? ""]));
  }

  /**
   * Get the pseudonymous id used in a customer's events.
   *
   * @param customerId A customer.
   * @returns The id.
   */
  async subjectOf(customerId: string): Promise<string> {
    const [customer] = await this.container
      .resolve(Modules.CUSTOMER)
      .listCustomers({ id: customerId });
    return subjectOf(customer?.metadata, customerId);
  }
}
