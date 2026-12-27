import { createHash, createPublicKey, verify } from "node:crypto";
import { CommandError } from "./env-file.ts";

/** Where npm publishes the keys it signs packages with. Never the registry of the server. */
const KEYS_URL = "https://registry.npmjs.org/-/npm/v1/keys";
const TIMEOUT_MS = 15_000;

/** A key of npm. */
export interface RegistryKey {
  keyid: string;
  /** The public key, in base64. */
  key: string;
  /** When npm stopped using it; null for the one in use. */
  expires: string | null;
}

/** What the registry says of a package. */
export interface SignedPackage {
  name: string;
  version: string;
  signatures: readonly { keyid: string; sig: string }[];
  /** The day it was published, which its key has to cover. */
  publishedAt: string;
}

/** @returns The keys of npm. @throws If they cannot be read. */
export async function readKeys(): Promise<RegistryKey[]> {
  const answer = await fetch(KEYS_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!answer.ok) throw new CommandError("npm did not give the keys that it signs with.");
  return ((await answer.json()) as { keys: RegistryKey[] }).keys;
}

/**
 * Check that npm signed exactly this archive, under this name and this version.
 *
 * @param about The package, with its signatures.
 * @param archive The file that was downloaded.
 * @param keys The keys of npm.
 * @throws {CommandError} If no signature is right.
 */
export function checkSignature(
  { name, version, signatures, publishedAt }: SignedPackage,
  archive: Buffer,
  keys: readonly RegistryKey[],
): void {
  const integrity = `sha512-${createHash("sha512").update(archive).digest("base64")}`;
  const signed = Buffer.from(`${name}@${version}:${integrity}`);
  const isSigned = signatures.some(({ keyid, sig }) => {
    const known = keys.find((key) => key.keyid === keyid);
    if (!known || (known.expires && Date.parse(known.expires) < Date.parse(publishedAt))) {
      return false;
    }
    const key = createPublicKey({
      key: Buffer.from(known.key, "base64"),
      format: "der",
      type: "spki",
    });
    return verify("sha256", signed, key, Buffer.from(sig, "base64"));
  });
  if (!isSigned) throw new CommandError(`${name} ${version} is not signed by npm.`);
}
