import { compileMDX } from "next-mdx-remote/rsc";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { storeConfig } from "../testing/fixtures.js";
import { onlyApprovedComponents } from "./approved-components.js";
import { PageList, parsePage, REQUIRED_PAGES } from "./page-list.js";
import { settingText } from "./setting-text.js";

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "pages-"));
  for (const slug of REQUIRED_PAGES) write(`en/${slug}`, slug === "cookies" ? "version: 3" : "");
});
afterEach(() => rmSync(directory, { recursive: true }));

function write(path: string, extra = "") {
  const file = join(directory, `${path}.mdx`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `---\ntitle: ${path}\ndescription: About it\n${extra}\n---\nText`);
}

describe("PageList", () => {
  it("accepts complete content and uses a language's pages for its countries", () => {
    const pages = new PageList(directory, ["en", "en-BE"]);
    expect(pages.check()).toEqual([]);
    expect(pages.find("en-BE", "terms")).toMatchObject({ locale: "en-BE", title: "en/terms" });
    expect(pages.policyVersion("en")).toBe("3");
    write("en-BE/terms");
    expect(pages.find("en-BE", "terms")!.title).toBe("en-BE/terms");
  });

  it("stops the build when a required page is missing in a language", () => {
    rmSync(join(directory, "en/returns.mdx"));
    write("en/cookies");
    expect(() => new PageList(directory, ["en", "fr"]).check()).toThrow(
      /en: the page "returns" is missing\nen: the page "cookies" needs a "version"\nfr: the page "terms"/,
    );
  });

  it("warns when two pages answer the same query", () => {
    write("en/guides/a", "keyword: Best lamp");
    write("en/guides/b", "keyword: best lamp");
    expect(new PageList(directory, ["en"]).check()).toEqual([
      'en: "guides/a" and "guides/b" both target "best lamp"',
    ]);
  });
});

describe("parsePage", () => {
  const page = (front: string) => () => parsePage(`---\n${front}\n---\nText`, "en", "p");

  it("explains what is wrong", () => {
    expect(() => parsePage("Text", "en", "p")).toThrow("en/p.mdx has no front matter");
    expect(page("title: A")).toThrow("description");
    expect(page("title: A\ndescription: B\ntypo: C")).toThrow("typo");
    expect(page("title: A\ndescription: B\nkind: guide")).toThrow("at least one product");
  });
});

describe("settingText", () => {
  it("shows a setting in the language of the page", () => {
    const config = storeConfig();
    expect(settingText(config, "identity.name", "en")).toBe(config.identity.name);
    expect(settingText(config, "retention.consentDays", "en")).toBe("1,825");
    expect(settingText(config, "security.customerSessionDays", "en")).toBe("30");
  });

  it("shows a dash for what the store did not fill in, and nothing internal", () => {
    expect(settingText(storeConfig(), "identity.legalEntity.vatNumber", "en")).toBe("–");
    expect(settingText(storeConfig(), "economics.marginFloorPercent", "en")).toBe("–");
  });
});

describe("onlyApprovedComponents", () => {
  const compile = (source: string) =>
    compileMDX({
      source,
      options: { mdxOptions: { remarkPlugins: [onlyApprovedComponents] } },
      components: { ProductCard: () => null, Faq: () => null, FaqItem: () => null },
    });

  it("accepts text and the kit's components", async () => {
    const source =
      '# Title\n\n[link](/terms)\n\n<ProductCard product="lamp" />\n\n<Faq>\n<FaqItem question="Why?">Because</FaqItem>\n</Faq>';
    await expect(compile(source)).resolves.toBeDefined();
  });

  it.each([
    ["an unknown component", "<Script />"],
    ["raw HTML", '<iframe src="https://evil.test" />'],
    ["an inherited name", "<constructor />"],
    ["a fragment", "<>text</>"],
    ["a setting that is not public", '<Setting name="economics.marginFloorPercent" />'],
    ["a setting without a name", "<Setting />"],
    ["an expression", "{process.env.SECRET}"],
    ["an expression in a line", "Text {1 + 1}"],
    ["an import", 'import fs from "node:fs"'],
    ["an export", "export const a = 1"],
    ["code in an attribute", "<ProductCard product={process.env.SECRET} />"],
    ["spread attributes", "<ProductCard {...globalThis} />"],
    ["an unknown attribute", '<ProductCard product="a" onClick="alert(1)" />'],
  ])("refuses %s", async (_name, source) => {
    await expect(compile(source)).rejects.toThrow(/allowed|only accepts|not a setting/);
  });
});
