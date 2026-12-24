import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

/**
 * List the lines of the packages that hold a denied term.
 *
 * @param {string[]} files Paths to read.
 * @param {string[]} terms Denied terms.
 * @returns {string[]} One "path:line: term" entry per match.
 */
function findBrandTerms(files, terms) {
  return files.flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .flatMap((line, index) =>
        terms
          .filter((term) => line.toLowerCase().includes(term.toLowerCase()))
          .map((term) => `${file}:${index + 1}: ${term}`),
      ),
  );
}

const { terms } = JSON.parse(readFileSync("scripts/brand-deny-list.json", "utf8"));
const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "packages"],
  { encoding: "utf8" },
)
  .split("\n")
  // Git still lists a file whose deletion is not committed yet.
  .filter((file) => /\.(ts|tsx|js|mjs|css|json|mdx|md|html)$/.test(file) && existsSync(file));

const matches = findBrandTerms(files, terms);
if (matches.length > 0) {
  console.error(`Brand terms found in the packages:\n${matches.join("\n")}`);
  process.exit(1);
}
console.log(`Brand check passed: ${files.length} files, ${terms.length} denied terms.`);
