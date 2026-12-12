import type {
  OpenAnswerDocument,
  OpenAnswerNode,
  OpenInlineNode,
} from "@/core/entities/contest.entity";

export type {
  OpenAnswerDocument,
  OpenAnswerNode,
  OpenInlineNode,
};

export const createEmptyOpenAnswerDocument = (): OpenAnswerDocument => ({
  version: 1,
  nodes: [{ type: "paragraph", children: [] }],
});

export function isOpenAnswerDocument(value: unknown): value is OpenAnswerDocument {
  if (!value || typeof value !== "object") return false;
  const document = value as Partial<OpenAnswerDocument>;
  if (document.version !== 1 || !Array.isArray(document.nodes)) return false;
  return document.nodes.every(
    (node) =>
      node?.type === "paragraph" &&
      Array.isArray(node.children) &&
      node.children.every(
        (child) =>
          (child?.type === "text" && typeof child.text === "string") ||
          (node.format !== "code" && child?.type === "math" && typeof child.latex === "string"),
      ),
  );
}

export function normalizeOpenAnswerDocument(
  value: unknown,
): OpenAnswerDocument {
  if (typeof value === "string") return { version: 1, nodes: value.split("\n").map(text => ({ type: "paragraph", children: text ? [{ type: "text", text }] : [] })) };
  if (!isOpenAnswerDocument(value)) return createEmptyOpenAnswerDocument();
  if (value.nodes.length === 0) return createEmptyOpenAnswerDocument();
  return value;
}
