import { describe, expect, it } from "vitest";

import {
  isOpenAnswerDocument,
  normalizeOpenAnswerDocument,
} from "./openAnswerDocument";

describe("open answer document", () => {
  it("keeps legacy text and blank lines in the unified editor", () => {
    expect(normalizeOpenAnswerDocument("第一段\n\nsecond")).toEqual({ version: 1, nodes: [
      {type: "paragraph", children: [{type: "text", text: "第一段"}]},
      {type: "paragraph", children: []},
      {type: "paragraph", children: [{type: "text", text: "second"}]},
    ]});
  });
  it("recognizes versioned open answer documents", () => {
    expect(isOpenAnswerDocument({ version: 1, nodes: [] })).toBe(true);
    expect(isOpenAnswerDocument({ version: 2, nodes: [] })).toBe(false);
    expect(isOpenAnswerDocument("not a document")).toBe(false);
  });

  it("rejects documents whose math nodes are not latex-shaped", () => {
    expect(
      isOpenAnswerDocument({
        version: 1,
        nodes: [
          {
            type: "paragraph",
            children: [{ type: "math", template: "fraction", fields: {} }],
          },
        ],
      }),
    ).toBe(false);
  });

  it("normalizes empty / invalid input to an empty document", () => {
    expect(normalizeOpenAnswerDocument(null).nodes).toEqual([
      { type: "paragraph", children: [] },
    ]);
    expect(normalizeOpenAnswerDocument({ version: 1, nodes: [] }).nodes).toEqual([
      { type: "paragraph", children: [] },
    ]);
  });
});
