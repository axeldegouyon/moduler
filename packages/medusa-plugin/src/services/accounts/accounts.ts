import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import {
  createInvitesWorkflow,
  deleteInvitesWorkflow,
  refreshInviteTokensWorkflow,
  removeUserAccountWorkflow,
  updateUsersWorkflow,
} from "@medusajs/medusa/core-flows";
import type { StoreConfig } from "@modulerjs/config";
import { hashToken } from "../../lib/crypto";
import type AccountsModuleService from "../../modules/accounts/service";
import type { OperatorRole } from "../../modules/accounts/service";
import type { Emails } from "../notifications/emails";

interface Dependencies {
  container: MedusaContainer;
  store: AccountsModuleService;
  emails: Pick<Emails, "send">;
  config: Pick<StoreConfig, "identity" | "defaultLocale">;
  adminUrl: string;
}

/** An account, as the admin shows it. */
export interface AccountView {
  id: string;
  user_id: string | null;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  role: OperatorRole;
  status: "ACTIVE" | "INVITED";
  created_at: Date;
}

export interface AccountChanges {
  email?: string;
  first_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
  role?: OperatorRole;
}

const PROVIDER = "emailpass";

/** Adds, changes and removes the people who use the admin. */
export class Accounts {
  /** @param deps The services it relies on. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Get what an operator may do. It is read at each request, so that a change works at once.
   *
   * @param userId Medusa's user.
   * @returns Their role, or null when they have none.
   */
  async roleOf(userId: string): Promise<OperatorRole | null> {
    const { store, container } = this.deps;
    const [account] = await store.listOperatorAccounts({ user_id: userId });
    if (account) return account.role;
    const [user] = await container.resolve(Modules.USER).listUsers({ id: userId });
    return user ? store.claim(user.id, user.email) : null;
  }

  /** @returns Every account and invitation, oldest first. */
  async list(): Promise<AccountView[]> {
    const { store, container } = this.deps;
    const [accounts, users] = await Promise.all([
      store.listOperatorAccounts({}, { take: null as never, order: { created_at: "ASC" } }),
      container.resolve(Modules.USER).listUsers({}, { take: null as never }),
    ]);
    const byId = new Map(users.map((user) => [user.id, user]));
    const byEmail = new Map(users.map((user) => [user.email.toLowerCase(), user]));
    for (const account of accounts) {
      const accepted = account.user_id ? undefined : byEmail.get(account.email);
      if (!accepted) continue;
      await store.claim(accepted.id, account.email);
      account.user_id = accepted.id;
    }
    return accounts.map((account) => {
      const user = account.user_id ? byId.get(account.user_id) : undefined;
      return {
        id: account.id,
        user_id: account.user_id,
        email: account.email,
        first_name: user?.first_name ?? null,
        last_name: user?.last_name ?? null,
        phone: account.phone,
        role: account.role,
        status: account.user_id ? "ACTIVE" : "INVITED",
        created_at: account.created_at,
      };
    });
  }

  /**
   * Invite someone. They choose their password from the link they get by email.
   *
   * @param person Their email, phone and role.
   * @param operatorId Who invites them.
   * @throws {MedusaError} If the email already has an account.
   */
  async invite(
    person: { email: string; phone?: string; role: OperatorRole },
    operatorId: string,
  ): Promise<void> {
    const { store, container } = this.deps;
    const email = person.email.trim().toLowerCase();
    await this.refuseKnown(email);
    const account = await store.createOperatorAccounts({
      email,
      role: person.role,
      phone: person.phone ?? null,
      updated_by: operatorId,
    });
    try {
      const { result } = await createInvitesWorkflow(container).run({
        input: { invites: [{ email }] },
      });
      await this.sendInvite(email, result[0]!.token);
    } catch (error) {
      await store.deleteOperatorAccounts([account.id]);
      await this.deleteInvite(email);
      throw error;
    }
  }

  /**
   * Send an invitation again, with a new link.
   *
   * @param id The account.
   * @throws {MedusaError} If the invitation was already accepted.
   */
  async resend(id: string): Promise<void> {
    const { store, container } = this.deps;
    const account = await store.retrieveOperatorAccount(id);
    const [invite] = await container
      .resolve(Modules.USER)
      .listInvites({ email: account.email } as never);
    if (account.user_id || !invite) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This invitation was already accepted");
    }
    const { result } = await refreshInviteTokensWorkflow(container).run({
      input: { invite_ids: [invite.id] },
    });
    await this.sendInvite(account.email, result[0]!.token);
  }

  /**
   * Change an account.
   *
   * @param id The account.
   * @param changes The new values.
   * @param operatorId Who changes it.
   * @returns What changed, for the log; the role is the only value it holds.
   * @throws {MedusaError} If the email is taken, or the store would have no owner left.
   */
  async change(id: string, changes: AccountChanges, operatorId: string): Promise<string[]> {
    const { store, container } = this.deps;
    const { first_name, last_name, phone, role } = changes;
    const current = await store.retrieveOperatorAccount(id);
    const email = changes.email?.trim().toLowerCase();
    const isNewEmail = email !== undefined && email !== current.email;
    if (isNewEmail) {
      if (!current.user_id) {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Remove this invitation, then invite the other email",
        );
      }
      await this.refuseKnown(email);
    }
    const before = await store.change(
      id,
      {
        ...(isNewEmail && { email }),
        ...(role && { role }),
        ...(phone !== undefined && { phone }),
      },
      operatorId,
    );
    if (before.user_id && (isNewEmail || first_name !== undefined || last_name !== undefined)) {
      await updateUsersWorkflow(container).run({
        input: {
          updates: [
            {
              id: before.user_id,
              ...(first_name !== undefined && { first_name }),
              ...(last_name !== undefined && { last_name }),
              ...(isNewEmail && { email }),
            } as never,
          ],
        },
      });
      if (isNewEmail) await this.renameSignIn(before.email, email);
    }
    return Object.keys(changes).map((name) =>
      name === "role" && role !== before.role ? `role: ${before.role} → ${role}` : name,
    );
  }

  /**
   * Remove an account, or an invitation. Its sessions stop working at once.
   *
   * @param id The account.
   * @param operatorId Who removes it.
   * @throws {MedusaError} If it is the operator's own, or the last owner.
   */
  async remove(id: string, operatorId: string): Promise<void> {
    const { store, container } = this.deps;
    const account = await store.retrieveOperatorAccount(id);
    if (account.user_id === operatorId) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "You cannot remove your own account");
    }
    await store.remove(id);
    if (account.user_id) {
      await removeUserAccountWorkflow(container).run({ input: { userId: account.user_id } });
    } else await this.deleteInvite(account.email);
  }

  /**
   * Refuse an invitation that is used with another email, which would get its role.
   *
   * @param token The token of the invitation.
   * @param email The email that was typed, if any.
   * @throws {MedusaError} If the token is not valid, or the emails differ.
   */
  async checkInvite(token: string, email: string | undefined): Promise<void> {
    const invite = await this.deps.container.resolve(Modules.USER).validateInviteToken(token);
    if (email !== undefined && email.trim().toLowerCase() !== invite.email.toLowerCase()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Use the email address that received the invitation",
      );
    }
  }

  /** @param email An email. @throws {MedusaError} If someone already uses it. */
  private async refuseKnown(email: string): Promise<void> {
    const { store, container } = this.deps;
    const [accounts, users] = await Promise.all([
      store.listOperatorAccounts({ email }),
      container.resolve(Modules.USER).listUsers({ email }),
    ]);
    if (accounts.length + users.length === 0) return;
    throw new MedusaError(MedusaError.Types.DUPLICATE_ERROR, "This email already has an account");
  }

  /** @param from The email used to sign in. @param to The one that replaces it. */
  private async renameSignIn(from: string, to: string): Promise<void> {
    const auth = this.deps.container.resolve(Modules.AUTH);
    const [identity] = await auth.listProviderIdentities({ entity_id: from, provider: PROVIDER });
    if (identity) await auth.updateProviderIdentities({ id: identity.id, entity_id: to } as never);
  }

  /** @param email Who was invited. */
  private async deleteInvite(email: string): Promise<void> {
    const { container } = this.deps;
    const invites = await container.resolve(Modules.USER).listInvites({ email } as never);
    if (invites.length === 0) return;
    await deleteInvitesWorkflow(container).run({
      input: { ids: invites.map(({ id }) => id) },
    });
  }

  /** @param email Who is invited. @param token The token of the invitation. */
  private async sendInvite(email: string, token: string): Promise<void> {
    const { emails, config, adminUrl } = this.deps;
    const url = new URL("/app/invite", adminUrl);
    url.search = new URLSearchParams({ token }).toString();
    await emails.send({
      template: "operator_invite",
      to: email,
      locale: config.defaultLocale,
      idempotencyKey: `operator-invite:${hashToken(token)}`,
      data: { store_name: config.identity.name, invite_url: url.href },
    });
  }
}
