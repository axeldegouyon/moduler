import type { Node } from "unist";
import { visit } from "unist-util-visit";

interface MarkdownNode extends Node {
  url?: string;
  depth?: number;
}

const MEDIA = "media:";
/** Pages of the store, a part of the page, and what opens a website, an email or a call. */
const SAFE_LINK = /^(https?:\/\/|mailto:|tel:|#|\/(?![/\\]))/i;

/**
 * A remark plugin for the pages written in the admin. It keeps only the links that are safe to
 * follow and the pictures of the media library, and leaves the main title to the page.
 *
 * @returns The plugin.
 */
export function onlyPlainMarkdown() {
  return (tree: Node): void => {
    visit(tree, (node: MarkdownNode) => {
      if (node.type === "heading" && node.depth === 1) node.depth = 2;
      if (node.type === "link" || node.type === "definition") {
        if (!SAFE_LINK.test(node.url ?? "")) node.url = "#";
      }
      if (node.type === "image" && !node.url?.startsWith(MEDIA)) node.url = "";
    });
  };
}

/** @param address The address of a picture in a page. @returns The id in the library, or null. */
export function mediaIdOf(address: unknown): string | null {
  return typeof address === "string" && address.startsWith(MEDIA)
    ? address.slice(MEDIA.length)
    : null;
}
