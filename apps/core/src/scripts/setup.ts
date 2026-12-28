import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import type { ExecArgs } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { createOperator, hasOwner } from "@moduler/core/services/store/operator";
import configure from "./configure";

const LATER =
  "The store has no owner yet, so nobody can open the admin: run “npm run setup” again.";

/**
 * Prepare the store of a developer: its database, then the owner who opens the admin, whom it asks
 * for when there is none. A server has `./moduler deploy`, which asks for them too.
 *
 * `MODULER_OPERATOR_EMAIL` and `MODULER_OPERATOR_PASSWORD` answer the questions. They also create
 * another owner, for a developer who can no longer sign in.
 *
 * @param args Medusa's container.
 * @throws If something cannot be applied, or these variables are refused.
 */
export default async function setup({ container, args }: ExecArgs): Promise<void> {
  await configure({ container, args });
  const { MODULER_OPERATOR_EMAIL: email, MODULER_OPERATOR_PASSWORD: password } = process.env;
  if (email || password) {
    const isNew = await createOperator(container, { email, password });
    console.log(isNew ? `${email} can open the admin` : `${email} has an account already`);
    return;
  }
  if (await hasOwner(container)) return;
  // Without a terminal, a question would wait for ever.
  if (!process.stdin.isTTY) return console.log(LATER);
  console.log("\nThe store has no owner yet. Who opens the admin?");
  for (;;) {
    const owner = await ask("Email: ");
    const secret = owner === null ? null : await ask("Password: ", true);
    if (owner === null || secret === null) return console.log(`\n${LATER}`);
    try {
      await createOperator(container, { email: owner, password: secret });
      return console.log(`${owner} can open the admin`);
    } catch (error) {
      if (!MedusaError.isMedusaError(error)) throw error;
      console.log((error as Error).message);
    }
  }
}

/**
 * Read a line of the terminal.
 *
 * @param question What is shown before it.
 * @param isSecret Hides what is typed.
 * @returns The line; null when the developer leaves with Ctrl+C or Ctrl+D.
 */
async function ask(question: string, isSecret = false): Promise<string | null> {
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!isSecret) process.stdout.write(chunk as Buffer);
      done();
    },
  });
  if (isSecret) process.stdout.write(question);
  const reader = createInterface({ input: process.stdin, output, terminal: true });
  try {
    return await new Promise<string | null>((resolve, reject) => {
      reader.once("SIGINT", () => resolve(null));
      reader.once("close", () => resolve(null));
      reader.question(isSecret ? "" : question).then((line) => resolve(line.trim()), reject);
    });
  } finally {
    reader.close();
    if (isSecret) process.stdout.write("\n");
  }
}
