import type { Node } from "unist";
import { visit } from "unist-util-visit";
import { isPageSetting } from "./setting-text.js";

/** The kit's components a page may use, with their attributes. */
export const APPROVED_COMPONENTS: Readonly<Record<string, readonly string[]>> = {
  ProductGrid: ["products", "category", "limit"],
  ProductCard: ["product"],
  BundleOffer: ["product"],
  Faq: ["title"],
  FaqItem: ["question"],
  EmailCapture: ["benefit", "source"],
  ContactForm: [],
  Setting: ["name"],
};

interface JsxNode extends Node {
  name: string | null;
  attributes: { type: string; name?: string; value?: unknown }[];
}

const EXECUTABLE = new Set(["mdxjsEsm", "mdxFlowExpression", "mdxTextExpression"]);

/**
 * A remark plugin that refuses everything a page could execute: imports, expressions, raw
 * HTML, unknown components and attributes that are not plain text.
 *
 * @returns The plugin.
 */
export function onlyApprovedComponents() {
  return (tree: Node): void => {
    visit(tree, (node) => {
      const line = node.position?.start.line ?? 0;
      if (EXECUTABLE.has(node.type)) throw new Error(`Line ${line}: code is not allowed in a page`);
      if (node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement") return;
      const { name, attributes } = node as JsxNode;
      const allowed = Object.hasOwn(APPROVED_COMPONENTS, name ?? "")
        ? APPROVED_COMPONENTS[name!]!
        : null;
      if (!allowed) throw new Error(`Line ${line}: <${name ?? ""}> is not allowed in a page`);
      for (const attribute of attributes) {
        const isText = attribute.type === "mdxJsxAttribute" && typeof attribute.value === "string";
        if (!isText || !allowed.includes(attribute.name!)) {
          throw new Error(
            `Line ${line}: <${name}> only accepts text in ${allowed.join(", ") || "nothing"}`,
          );
        }
      }
      if (name === "Setting") {
        const setting = attributes[0]?.value;
        if (typeof setting !== "string" || !isPageSetting(setting)) {
          throw new Error(`Line ${line}: "${setting}" is not a setting a page can show`);
        }
      }
    });
  };
}
