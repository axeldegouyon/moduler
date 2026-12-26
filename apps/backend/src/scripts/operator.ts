import type { ExecArgs } from "@medusajs/framework/types";
import { createOperator } from "@modulerjs/core/services/store/operator";

/**
 * Create the operator of `OPERATOR_EMAIL` and `OPERATOR_PASSWORD`, who opens the admin. The
 * password is never written in `.env`.
 *
 * @param args Medusa's container.
 * @throws If a variable is missing or refused.
 */
export default async function operator({ container }: ExecArgs): Promise<void> {
  const { OPERATOR_EMAIL: email, OPERATOR_PASSWORD: password } = process.env;
  const isNew = await createOperator(container, { email, password });
  container.resolve("logger").info(isNew ? "The operator is created" : "This operator exists");
}
