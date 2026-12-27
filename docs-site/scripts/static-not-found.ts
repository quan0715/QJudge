import { parse, serialize, type DefaultTreeAdapterTypes } from "parse5";

// Hosting serves this page at arbitrary paths. Keep the prerendered error page
// and styles, but do not bootstrap the router for a route it cannot match.
export function staticNotFound(html: string): string {
  const document = parse(html);
  function visit(parent: DefaultTreeAdapterTypes.ParentNode) {
    parent.childNodes = parent.childNodes.filter((node) => {
      if (!("tagName" in node)) return true;
      if (node.tagName === "script") return false;
      if (node.tagName === "link" && node.attrs.some(({ name, value }) =>
        name === "rel" && value.toLowerCase().split(/\s+/).includes("modulepreload")
      )) return false;
      visit(node);
      if ("content" in node) visit(node.content);
      return true;
    });
  }
  visit(document);
  return serialize(document);
}
