import {
  createCustomerAccountWorkflow,
  updateCustomersWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import { hashToken } from "../../lib/crypto";
import type AffiliatesModuleService from "../../modules/affiliates/service";
import type EventsModuleService from "../../modules/events/service";
import type { ActivityLog } from "../logs/activity-log";
import type { Emails } from "../notifications/emails";
import type { SignedLinks } from "../orders/order-links";
import type { SignInGuard } from "./sign-in-guard";

/** Provider name kept on the identities created here; Medusa cannot sign them in with a password. */
const PROVIDER = "email-link";

export type LinkActor = "customer" | "affiliate";

interface Dependencies {
  container: MedusaContainer;
  affiliates: AffiliatesModuleService;
  events: Pick<EventsModuleService, "processWebhookOnce">;
  emails: Pick<Emails, "send">;
  links: SignedLinks;
  config: Pick<StoreConfig, "identity" | "links" | "security">;
  guard: Pick<SignInGuard, "mayEmail">;
  logs: Pick<ActivityLog, "recordSignIn">;
}

/** Signs customers and affiliates in with a link sent by email, so there is no password to steal. */
export class SignIn {
  /** @param deps The services it coordinates. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Send a sign-in link. The caller answers the same thing whether the email is known or not, and
   * also when too many links were asked for.
   *
   * @param actor Who signs in.
   * @param email The email.
   * @param locale The language of the email.
   */
  async request(actor: LinkActor, email: string, locale: string): Promise<void> {
    const address = email.trim().toLowerCase();
    if (actor === "affiliate" && !(await this.findAffiliate(address))) return;
    const { links, emails, config, guard } = this.deps;
    if (!(await guard.mayEmail(address))) return;
    const { signInMinutes } = config.links;
    const url = links.link(
      locale,
      actor === "customer" ? "account/sign-in" : "affiliates/sign-in",
      `${actor}-sign-in`,
      address,
      signInMinutes / (24 * 60),
    );
    await emails.send({
      template: `${actor}_sign_in`,
      to: address,
      locale,
      idempotencyKey: `sign-in:${hashToken(url)}`,
      data: { store_name: config.identity.name, sign_in_url: url, valid_minutes: signInMinutes },
    });
  }

  /**
   * Open a session from a link, which works once.
   *
   * @param actor Who signs in.
   * @param token The token of the link.
   * @param origin Where the link is opened, for the log.
   * @returns The session's token.
   * @throws {MedusaError} If the link is invalid, expired or already used.
   */
  async confirm(
    actor: LinkActor,
    token: string,
    origin: { ip?: string; device?: string } = {},
  ): Promise<string> {
    const email = this.deps.links.verify(`${actor}-sign-in`, token);
    let session: string | null = null;
    if (email) {
      await this.deps.events.processWebhookOnce("sign-in", hashToken(token), async () => {
        const id =
          actor === "customer"
            ? await this.ensureCustomer(email)
            : (await this.findAffiliate(email))?.id;
        if (id) session = this.issue(actor, id, await this.identityOf(actor, email, id));
      });
    }
    await this.deps.logs.recordSignIn({
      actor_type: actor,
      method: "EMAIL_LINK",
      outcome: session ? "SUCCEEDED" : "FAILED",
      email: email ?? undefined,
      ...origin,
    });
    if (!session) {
      throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "This link is not valid any more");
    }
    return session;
  }

  /**
   * @param email An email.
   * @returns The affiliate allowed to sign in with it, also once the store turned affiliates off:
   *   they still say how to pay them what they earned.
   */
  private async findAffiliate(email: string) {
    const [affiliate] = await this.deps.affiliates.listAffiliates({
      contact_email: email,
      status: ["ACTIVE", "PAUSED"],
    });
    return affiliate;
  }

  /**
   * Find or create the account of a verified email, and give it the orders placed as a guest.
   *
   * @param email The verified email.
   * @returns The customer id.
   */
  private async ensureCustomer(email: string): Promise<string> {
    const { container } = this.deps;
    const customers = await container.resolve(Modules.CUSTOMER).listCustomers({ email });
    const guests = customers.filter((customer) => !customer.has_account);
    let account = customers.find((customer) => customer.has_account);
    if (!account) {
      const { result } = await createCustomerAccountWorkflow(container).run({
        input: {
          authIdentityId: await this.identityOf("customer", email, null),
          customerData: {
            email,
            first_name: guests[0]?.first_name ?? undefined,
            last_name: guests[0]?.last_name ?? undefined,
            metadata: guests[0]?.metadata ?? undefined,
          },
        },
      });
      account = result;
    } else if (guests[0]?.metadata) {
      await updateCustomersWorkflow(container).run({
        input: {
          selector: { id: account.id },
          update: { metadata: { ...guests[0].metadata, ...account.metadata } },
        },
      });
    }
    await this.adoptOrders(
      guests.map((guest) => guest.id),
      account.id,
    );
    return account.id;
  }

  /** @param guestIds Guest customers with the same email. @param accountId Who gets their orders. */
  private async adoptOrders(guestIds: string[], accountId: string): Promise<void> {
    if (guestIds.length === 0) return;
    await this.deps.container
      .resolve(Modules.ORDER)
      .updateOrders({ customer_id: guestIds } as never, { customer_id: accountId });
  }

  /**
   * Find or create the identity Medusa expects behind a session.
   *
   * @param actor Who signs in.
   * @param email The verified email.
   * @param actorId The customer or affiliate, once it exists.
   * @returns The identity's id.
   */
  private async identityOf(
    actor: LinkActor,
    email: string,
    actorId: string | null,
  ): Promise<string> {
    const auth = this.deps.container.resolve(Modules.AUTH);
    const entity_id = `${actor}:${email}`;
    const [known] = await auth.listAuthIdentities({
      provider_identities: { entity_id, provider: PROVIDER },
    });
    if (known) return known.id;
    const created = await auth.createAuthIdentities({
      provider_identities: [{ provider: PROVIDER, entity_id }],
      ...(actorId && { app_metadata: { [`${actor}_id`]: actorId } }),
    });
    return created.id;
  }

  /** @param actor The kind of actor. @param id Its id. @param identityId Its identity. @returns The session. */
  private issue(actor: LinkActor, id: string, identityId: string): string {
    const { http } = this.deps.container.resolve(
      ContainerRegistrationKeys.CONFIG_MODULE,
    ).projectConfig;
    const { customerSessionDays, affiliateSessionDays } = this.deps.config.security;
    const days = actor === "customer" ? customerSessionDays : affiliateSessionDays;
    return generateJwtToken(
      {
        actor_id: id,
        actor_type: actor,
        auth_identity_id: identityId,
        app_metadata: { [`${actor}_id`]: id },
      },
      { secret: http.jwtSecret, expiresIn: `${days}d` },
    );
  }
}
