import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pack } from "../cli/src/packages/archive.ts";

/** The files of a sample module of another author. */
const MODULE = {
  "src/index.ts": "export default {};\n",
  "src/server.ts": "export default () => ({});\n",
  "src/install.ts": "export default async () => {};\n",
  "src/remove.ts": "export default async () => {};\n",
};

/** What a test changes in the sample module. */
export interface Sample {
  name?: string;
  version?: string;
  manifest?: Record<string, unknown>;
  /** Other files, or null for one that is missing. */
  files?: Record<string, string | null>;
}

/** @param sample What is different. @returns The folder of a module, to delete after the test. */
export function sampleFolder({ name = "module-email-own", version = "1.0.0", ...more }: Sample) {
  const folder = mkdtempSync(join(tmpdir(), "module-"));
  const about = { name, version, peerDependencies: { "@moduler/sdk": "^1.0.0" } };
  const files = {
    ...MODULE,
    "package.json": JSON.stringify({ ...about, scripts: { postinstall: "x" }, ...more.manifest }),
    ...more.files,
  };
  for (const [path, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(join(folder, path, ".."), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  return folder;
}

/** @param sample What is different. @returns The archive of a module. */
export function packed(sample: Sample = {}): ReturnType<typeof pack> {
  const folder = sampleFolder(sample);
  try {
    return pack(folder);
  } finally {
    rmSync(folder, { recursive: true });
  }
}
