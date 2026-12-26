import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { ACCOUNTS_MODULE } from "../modules/accounts";
import type AccountsModuleService from "../modules/accounts/service";

/**
 * Make owners of the operators who were there before the roles. Medusa runs it once, with the
 * migrations: later, a user without a role stays without one.
 */
export default async function assignOwnerRole({ container }: ExecArgs): Promise<void> {
  const users = await container.resolve(Modules.USER).listUsers({}, { take: null as never });
  const count = await container
    .resolve<AccountsModuleService>(ACCOUNTS_MODULE)
    .makeOwners(users.map(({ id, email }) => ({ id, email })));
  container.resolve(ContainerRegistrationKeys.LOGGER).info(`${count} accounts got the owner role`);
}
