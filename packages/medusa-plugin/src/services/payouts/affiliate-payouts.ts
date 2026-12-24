import { MedusaError } from "@medusajs/framework/utils";
import type { StoreConfig } from "@moduler/config";
import type AffiliatesModuleService from "../../modules/affiliates/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { Emails } from "../notifications/emails";
import type { SignedLinks } from "../orders/order-links";
import {
  type AffiliatePayoutGateway,
  type PayoutProvider,
  PayoutRefusedError,
  type PayoutState,
  type PayoutWebhook,
} from "./ports";

interface Dependencies {
  affiliates: AffiliatesModuleService;
  gateways: ReadonlyMap<PayoutProvider, AffiliatePayoutGateway>;
  emails: Pick<Emails, "send">;
  alerts: Pick<OperatorAlerts, "raise">;
  links: Pick<SignedLinks, "storeUrl">;
  logger: { error(message: string, context?: object): void };
  config: Pick<StoreConfig, "affiliates" | "identity" | "defaultLocale">;
}

/** Pays approved commissions. The commission ledger alone says what is owed. */
export class AffiliatePayouts {
  /** @param deps The services it coordinates. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Prepare a payout run on the days of the store's schedule.
   *
   * @param now The current time.
   */
  async runOnSchedule(now: Date = new Date()): Promise<void> {
    const { schedule } = this.deps.config.affiliates.payouts;
    const due = schedule === "weekly" ? now.getUTCDay() === 1 : now.getUTCDate() === 1;
    if (this.deps.gateways.size > 0 && due) await this.prepareRun();
  }

  /**
   * Group approved commissions into payouts. An operator approves them, unless the store
   * chose automatic runs.
   *
   * @returns The new payouts.
   */
  async prepareRun(): Promise<string[]> {
    const { affiliates, config, alerts } = this.deps;
    const { minimumAmount, providers, automatic } = config.affiliates.payouts;
    const { payoutIds, affiliatesWithoutMethod } = await affiliates.preparePayoutRun({
      minimumAmount,
      providers,
    });
    for (const id of affiliatesWithoutMethod) await this.askForMethod(id);
    if (payoutIds.length === 0) return [];
    if (automatic) {
      await affiliates.approvePayouts(payoutIds, "automatic");
      await this.sendApproved();
    } else {
      await alerts.raise({
        title: "Affiliate payouts wait for your approval",
        description: `${payoutIds.length} payouts are ready in Affiliates`,
      });
    }
    return payoutIds;
  }

  /**
   * Approve payouts and send them.
   *
   * @param payoutIds The payouts.
   * @param operatorId Who approves them.
   * @returns The payouts that were waiting for approval.
   */
  async approve(payoutIds: string[], operatorId: string): Promise<string[]> {
    const approved = await this.deps.affiliates.approvePayouts(payoutIds, operatorId);
    await this.sendApproved();
    return approved;
  }

  /** Send every approved payout, including those an earlier run could not send. */
  async sendApproved(): Promise<void> {
    const { affiliates, gateways, logger } = this.deps;
    const payouts = await affiliates.listAffiliatePayouts(
      { status: "APPROVED" },
      { relations: ["affiliate"] },
    );
    for (const payout of payouts) {
      const gateway = gateways.get(payout.provider as PayoutProvider);
      if (!gateway || !payout.affiliate.payout_account) continue;
      try {
        const { providerRef, result } = await gateway.send({
          payoutId: payout.id,
          idempotencyKey: payout.idempotency_key,
          amount: Number(payout.amount),
          currencyCode: payout.currency_code,
          account: payout.affiliate.payout_account,
        });
        await affiliates.markPayoutSent(payout.id, providerRef);
        await this.settle(payout.id, result);
      } catch (error) {
        if (error instanceof PayoutRefusedError) {
          await this.settle(payout.id, { state: "FAILED", reason: error.reason });
        } else {
          // Sent again by the next run, with the same idempotency key.
          logger.error("A payout could not be sent", error as Error);
        }
      }
    }
  }

  /** Ask the providers about sent payouts, in case a webhook was lost. */
  async pollSent(): Promise<void> {
    const { affiliates, gateways, logger } = this.deps;
    for (const payout of await affiliates.listAffiliatePayouts({ status: "SENT" })) {
      const gateway = gateways.get(payout.provider as PayoutProvider);
      if (!gateway || !payout.provider_ref) continue;
      try {
        await this.settle(payout.id, await gateway.getStatus(payout.provider_ref));
      } catch (error) {
        logger.error("The status of a payout could not be read", error as Error);
      }
    }
  }

  /**
   * Apply what a provider says.
   *
   * @param provider The provider.
   * @param webhook A verified webhook.
   */
  async onWebhook(provider: PayoutProvider, webhook: PayoutWebhook): Promise<void> {
    const { affiliates } = this.deps;
    if (webhook.kind === "account") {
      const [affiliate] = await affiliates.listAffiliates({
        payout_provider: provider,
        payout_account: webhook.account,
      });
      if (!affiliate) return;
      await affiliates.updateAffiliates({
        id: affiliate.id,
        payout_ready_at: webhook.ready ? (affiliate.payout_ready_at ?? new Date()) : null,
      });
    } else if (webhook.kind === "payout") {
      const [payout] = await affiliates.listAffiliatePayouts({
        provider,
        provider_ref: webhook.providerRef,
      });
      if (payout) await this.settle(payout.id, webhook.result);
    }
  }

  /**
   * Choose how an affiliate is paid, and tell them by email.
   *
   * @param affiliateId The signed-in affiliate.
   * @param method The provider, and the email for PayPal.
   * @param locale The language of the portal.
   * @returns The provider's page where the affiliate finishes, if any.
   * @throws {MedusaError} If the store does not pay through this provider.
   */
  async chooseMethod(
    affiliateId: string,
    method: { provider: PayoutProvider; email?: string },
    locale: string,
  ): Promise<{ url: string | null }> {
    const { affiliates, gateways, links, emails, config } = this.deps;
    const gateway = gateways.get(method.provider);
    if (!gateway) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This payout method is not offered");
    }
    const affiliate = await affiliates.retrieveAffiliate(affiliateId);
    const sameProvider = affiliate.payout_provider === method.provider;
    const given = method.provider === "PAYPAL" ? method.email?.trim().toLowerCase() : undefined;
    const { account, ready, url } = await gateway.onboard(
      {
        id: affiliate.id,
        email: affiliate.contact_email,
        account: given ?? (sameProvider ? affiliate.payout_account : null),
      },
      `${links.storeUrl}/${locale}/affiliates`,
    );
    const changed = !sameProvider || affiliate.payout_account !== account;
    await affiliates.updateAffiliates({
      id: affiliateId,
      payout_provider: method.provider,
      payout_account: account,
      payout_ready_at: ready ? new Date() : null,
    });
    if (changed) {
      await emails.send({
        template: "affiliate_payout_method_changed",
        to: affiliate.contact_email,
        locale,
        idempotencyKey: `payout-method:${affiliateId}:${Date.now()}`,
        data: {
          store_name: config.identity.name,
          first_name: affiliate.display_name,
          provider: method.provider,
          support_email: config.identity.supportEmail,
        },
      });
    }
    return { url };
  }

  /** @param payoutId A payout. @param result What the provider said. */
  private async settle(payoutId: string, result: PayoutState): Promise<void> {
    if (result.state === "PENDING") return;
    const { affiliates, alerts } = this.deps;
    const settled = await affiliates.settlePayout(
      payoutId,
      result.state === "PAID" ? { paid: true } : { paid: false, reason: result.reason },
    );
    if (settled && result.state === "FAILED") {
      await alerts.raise({
        title: "An affiliate payout failed",
        description: `${payoutId}: ${result.reason}. Its commissions will be in the next run`,
      });
    }
  }

  /** @param affiliateId An affiliate who is owed money and cannot be paid. */
  private async askForMethod(affiliateId: string): Promise<void> {
    const { affiliates, emails, config, links } = this.deps;
    const affiliate = await affiliates.retrieveAffiliate(affiliateId);
    await emails.send({
      template: "affiliate_payout_method_missing",
      to: affiliate.contact_email,
      locale: config.defaultLocale,
      idempotencyKey: `payout-method-missing:${affiliateId}:${new Date().toISOString().slice(0, 7)}`,
      data: {
        store_name: config.identity.name,
        first_name: affiliate.display_name,
        portal_url: `${links.storeUrl}/${config.defaultLocale}/affiliates`,
      },
    });
  }
}
