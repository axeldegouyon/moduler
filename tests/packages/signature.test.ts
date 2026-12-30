import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { expect, it } from "vitest";
import { checkSignature, type RegistryKey } from "../../cli/src/packages/signature.ts";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const archive = Buffer.from("the files");
const integrity = `sha512-${createHash("sha512").update(archive).digest("base64")}`;
const sig = sign("sha256", Buffer.from(`theme-linen@1.0.0:${integrity}`), privateKey).toString(
  "base64",
);
const key: RegistryKey = {
  keyid: "SHA256:one",
  key: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
  expires: null,
};
const about = {
  name: "theme-linen",
  version: "1.0.0",
  signatures: [{ keyid: key.keyid, sig }],
  publishedAt: "2026-12-01T00:00:00.000Z",
};

it("accepts the archive that npm signed", () => {
  expect(() => checkSignature(about, archive, [key])).not.toThrow();
});

it.each<[string, Partial<typeof about>, Buffer, RegistryKey[]]>([
  ["another archive", {}, Buffer.from("other files"), [key]],
  ["another name", { name: "theme-other" }, archive, [key]],
  ["another version", { version: "1.0.1" }, archive, [key]],
  ["no signature", { signatures: [] }, archive, [key]],
  ["a key that npm does not have", {}, archive, []],
  ["a key that was over", {}, archive, [{ ...key, expires: "2026-01-01T00:00:00.000Z" }]],
])("refuses %s", (_name, change, file, keys) => {
  expect(() => checkSignature({ ...about, ...change }, file, keys)).toThrow("not signed by npm");
});
