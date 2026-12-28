/**
 * Give the built backend the pictures uploaded in development: Medusa keeps them in the folder
 * it runs from, and the build has its own.
 *
 * Usage: node scripts/link-uploads.mjs, before the built backend starts
 */
import { existsSync, mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";

const backend = join(import.meta.dirname, "../apps/core");
const uploads = join(backend, "static");
const link = join(backend, ".medusa/server/static");

mkdirSync(uploads, { recursive: true });
// A junction needs no special right on Windows; the other systems ignore the type.
if (!existsSync(link)) symlinkSync(uploads, link, "junction");
