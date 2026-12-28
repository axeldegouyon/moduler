// Starts the commands of the store, once their own packages are there.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";

const root = resolve(import.meta.dirname, "..");

/** @param {string} path A file of the store. @returns What it holds; nothing when it is missing. */
function read(path) {
  try {
    return JSON.parse(readFileSync(join(root, path), "utf8"));
  } catch {
    return {};
  }
}

const { engines, dependencies } = read("package.json");
if (!process.features.typescript) {
  process.stderr.write(
    `Moduler needs Node.js ${engines.node}. On a server, install it with ./moduler setup --server.\n`,
  );
  process.exit(1);
}
// A server only has these packages, and an update of the store can change them.
const isReady = Object.entries(dependencies).every(
  ([name, version]) => read(`node_modules/${name}/package.json`).version === version,
);
if (!isReady) {
  // On the computer of a developer, that command would remove the applications.
  if (existsSync(join(root, "node_modules/core"))) {
    process.stderr.write('The packages of the store changed: run "npm install" first.\n');
    process.exit(1);
  }
  const options = ["--omit=dev", "--workspaces=false", "--ignore-scripts", "--no-audit"];
  execFileSync("npm", ["ci", ...options], { cwd: root, stdio: "inherit" });
}
await import("./src/main.ts");
