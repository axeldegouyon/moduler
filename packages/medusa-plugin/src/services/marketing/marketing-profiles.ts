import type { MarketingGateway } from "@modulerjs/config";
import { createCustomersWorkflow, updateCustomersWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { SUBJECT_KEY } from "../../lib/subject";
import type { EventPublisher } from "../events/event-publisher";

export interface CapturedContact {
  email: string;
  locale: string;
  subjectId: string;
  optIn: boolean;
  /** Where the email was given, for example `newsletter` or `checkout`. */
  source: string;
  policyVersion: string;
}

const PAGE = 200;

/** Keeps marketing choices the same in the store and in the marketing tool. */
export class MarketingProfiles {
  /**
   * @param container Medusa's container.
   * @param marketing The marketing tool, or null when the store has none.
   * @param events The outbox.
   */
  constructor(
    private readonly container: MedusaContainer,
    private readonly marketing: MarketingGateway | null,
    private readonly events: Pick<EventPublisher, "publish">,
  ) {}

  /**
   * Record an email given by a visitor, then create its marketing profile.
   *
   * @param contact The email and the choice made with it.
   */
  async capture(contact: CapturedContact): Promise<void> {
    const customers = this.container.resolve(Modules.CUSTOMER);
    const email = contact.email.trim().toLowerCase();
    const [guest] = await customers.listCustomers({ email, has_account: false });
    const known = guest?.metadata ?? {};
    const metadata = {
      ...known,
      [SUBJECT_KEY]: contact.subjectId,
      locale: contact.locale,
      // Leaving the box empty is not a withdrawal of an earlier agreement.
      ...(contact.optIn && {
        marketing_opt_in: true,
        marketing_opt_in_at: new Date().toISOString(),
        marketing_policy_version: contact.policyVersion,
      }),
    };
    if (guest) {
      await updateCustomersWorkflow(this.container).run({
        input: { selector: { id: guest.id }, update: { metadata } },
      });
    } else {
      await createCustomersWorkflow(this.container).run({
        input: { customersData: [{ email, metadata }] },
      });
    }
    await this.marketing?.identify({
      email,
      locale: contact.locale,
      ...(contact.optIn && { optIn: true }),
    });
    await this.events.publish({
      name: "contact.captured",
      subjectId: contact.subjectId,
      properties: { source: contact.source, locale: contact.locale, opt_in: contact.optIn },
    });
  }

  /**
   * Change a customer's marketing choice from the store.
   *
   * @param email The customer's email.
   * @param optIn The new choice.
   */
  async setOptIn(email: string, optIn: boolean): Promise<void> {
    await this.store([email.trim().toLowerCase()], optIn);
    await this.marketing?.setSubscription(email, optIn);
  }

  /**
   * Copy the unsubscribes of the marketing tool to the store.
   *
   * @returns How many contacts opted out.
   */
  async syncOptOuts(): Promise<number> {
    if (!this.marketing) return 0;
    const customers = this.container.resolve(Modules.CUSTOMER);
    let optedOut = 0;
    let cursor = "";
    for (;;) {
      const page = await customers.listCustomers(
        { id: { $gt: cursor }, metadata: { marketing_opt_in: true } } as never,
        { take: PAGE, order: { id: "ASC" } },
      );
      if (page.length === 0) return optedOut;
      cursor = page.at(-1)!.id;
      const emails = await this.marketing.listOptOuts(page.map((customer) => customer.email));
      if (emails.length > 0) await this.store(emails, false);
      optedOut += emails.length;
    }
  }

  /**
   * Save a choice on every customer record of the emails.
   *
   * @param emails The emails.
   * @param optIn The choice.
   */
  private async store(emails: string[], optIn: boolean): Promise<void> {
    const customers = this.container.resolve(Modules.CUSTOMER);
    for (const customer of await customers.listCustomers({ email: emails })) {
      await updateCustomersWorkflow(this.container).run({
        input: {
          selector: { id: customer.id },
          update: { metadata: { ...customer.metadata, marketing_opt_in: optIn } },
        },
      });
    }
  }
}
