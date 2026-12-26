import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { createUsersWorkflow } from "@medusajs/medusa/core-flows";
import { getRuntime } from "../../runtime";

/**
 * Create an operator who signs in with a password. One who exists is left as they are, so that
 * a deployment can run again.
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
  const { adminPasswordLength } = (await getRuntime(container)).config.security;
  if (!email.includes("@") || password.length < adminPasswordLength) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Give an email and a password of at least ${adminPasswordLength} characters`,
    );
  }
  const users = container.resolve(Modules.USER);
  const auth = container.resolve(Modules.AUTH);
  if ((await users.listUsers({ email })).length > 0) return false;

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
  return true;
}
