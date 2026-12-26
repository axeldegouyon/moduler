import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { createUsersWorkflow } from "@medusajs/medusa/core-flows";
import { getRuntime } from "../../runtime";

/**
 * Create the owner of a store, who signs in with a password. An account that exists is left as it
 * is, so that a deployment can run again; it only becomes an owner when the store has none.
 *
 * @param container Medusa's container.
 * @param operator Their email and password.
 * @returns Whether the operator was created.
 * @throws If the email is missing, the password is too short, or the account is refused.
 */
export async function createOperator(
  container: MedusaContainer,
  { email = "", password = "" }: { email?: string; password?: string },
): Promise<boolean> {
  const { config, accountStore } = await getRuntime(container);
  const { adminPasswordLength } = config.security;
  if (!email.includes("@") || password.length < adminPasswordLength) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Give an email and a password of at least ${adminPasswordLength} characters`,
    );
  }
  const users = container.resolve(Modules.USER);
  const auth = container.resolve(Modules.AUTH);
  const [known] = await users.listUsers({ email });
  if (known) {
    const [owner] = await accountStore.listOperatorAccounts({ role: "OWNER" }, { take: 1 });
    if (!owner) await accountStore.makeOwners([known]);
    return false;
  }

  const { result } = await createUsersWorkflow(container).run({ input: { users: [{ email }] } });
  const { authIdentity, error } = await auth.register("emailpass", { body: { email, password } });
  if (!authIdentity) {
    await users.deleteUsers(result.map(({ id }) => id));
    throw new MedusaError(MedusaError.Types.INVALID_DATA, error ?? "The account was refused");
  }
  await auth.updateAuthIdentities({
    id: authIdentity.id,
    app_metadata: { user_id: result[0]!.id },
  });
  await accountStore.makeOwners([{ id: result[0]!.id, email }]);
  return true;
}
