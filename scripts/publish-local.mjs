/**
 * Publish the built packages to a registry on this machine, so that a store can install them
 * before a release. Start it first with `npm run registry`.
 *
 * Usage: npm run publish:local
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const REGISTRY = process.env.LOCAL_REGISTRY ?? "http://localhost:4873";
const root = join(import.meta.dirname, "..", "packages");
const auth = `--//${new URL(REGISTRY).host}/:_authToken=${await createUser()}`;

/** @returns The token of a throwaway user, because npm publishes for a user only. */
async function createUser() {
  const name = `local-${Date.now()}`;
  const response = await fetch(`${REGISTRY}/-/user/org.couchdb.user:${name}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, password: crypto.randomUUID() }),
  });
  if (!response.ok) throw new Error(`The local registry refused a user (${response.status})`);
  return (await response.json()).token;
}

/** @param args Arguments of npm. @param cwd Where it runs. @param stdio What is shown. */
const npm = (args, cwd, stdio = "inherit") => execFileSync("npm", args, { cwd, stdio });

for (const folder of readdirSync(root)) {
  const directory = join(root, folder);
  const { name, version } = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
  try {
    // The same version is replaced, because it changes until it is really released.
    npm(
      ["unpublish", `${name}@${version}`, "--force", `--registry=${REGISTRY}`, auth],
      directory,
      "ignore",
    );
  } catch {
    // It was never published here.
  }
  npm(["publish", `--registry=${REGISTRY}`, auth, "--tag=latest", "--loglevel=error"], directory);
}
