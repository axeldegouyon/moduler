import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { visitorsOf } from "../../cli/src/packages/package-env.ts";

let root: string;
/** Install the module of a CDN, with what it says of its visitors. */
const install = (name: string, visitors?: unknown) => {
  const folder = join(root, "local/modules", name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), "{}");
  if (visitors) writeFileSync(join(folder, "visitors.json"), JSON.stringify(visitors));
};
const read = () => {
  const variables = visitorsOf(root);
  return [variables.get("VISITORS_HEADER"), variables.get("VISITORS_NETWORKS")];
};
beforeEach(() => (root = mkdtempSync(join(tmpdir(), "visitors-"))));
afterEach(() => rmSync(root, { recursive: true }));

it("believes only the networks of the CDN that the store has", () => {
  expect(read()).toEqual([undefined, undefined]);
  install("cdn-cloudfront");
  install("payment-stripe", { networks: ["203.0.113.0/24"] });
  expect(read()).toEqual([undefined, undefined]);
  install("cdn-plain", { networks: ["198.51.100.0/24", "2001:db8::/32"] });
  expect(read()).toEqual(["X-Forwarded-For", "198.51.100.0/24 2001:db8::/32"]);
  // While a store moves from one CDN to another, it has both.
  install("cdn-own", { header: "Own-IP", networks: ["192.0.2.0/24"] });
  expect(read()).toEqual(["Own-IP X-Forwarded-For", "192.0.2.0/24 198.51.100.0/24 2001:db8::/32"]);
});

it.each([
  { header: "A }", networks: [] },
  { networks: ["0.0.0.0/0 }"] },
  { networks: "10.0.0.0/8" },
  {},
])("refuses %j, which would go in a configuration", (visitors) => {
  install("cdn-own", visitors);
  expect(read).toThrow("does not hold the header and the networks");
});
