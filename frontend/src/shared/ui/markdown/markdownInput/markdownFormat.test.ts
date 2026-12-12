import { describe, expect, it } from "vitest";
import { applyMarkdownFormat, insertMarkdown } from "./markdownFormat";

const at = (text: string) => {
  // "[" and "]" mark the selection; "|" marks a caret.
  const caret = text.indexOf("|");
  if (caret >= 0) {
    const value = text.slice(0, caret) + text.slice(caret + 1);
    return { value, start: caret, end: caret };
  }
  const start = text.indexOf("[");
  const end = text.indexOf("]") - 1;
  return { value: text.replace("[", "").replace("]", ""), start, end };
};
const show = ({ value, start, end }: { value: string; start: number; end: number }) =>
  start === end ? value.slice(0, start) + "|" + value.slice(start) : value.slice(0, start) + "[" + value.slice(start, end) + "]" + value.slice(end);

describe("inline formats", () => {
  it("wraps the selection and keeps it selected", () => {
    expect(show(applyMarkdownFormat(at("請[注意]時間"), "bold"))).toBe("請**[注意]**時間");
    expect(show(applyMarkdownFormat(at("請[注意]時間"), "italic"))).toBe("請*[注意]*時間");
  });

  it("puts the caret between the marks when nothing is selected", () => {
    expect(show(applyMarkdownFormat(at("請|時間"), "bold"))).toBe("請**|**時間");
  });

  it("links the selection and selects the address to fill in", () => {
    expect(show(applyMarkdownFormat(at("見[說明]"), "link"))).toBe("見[說明]([url])");
  });
});

describe("line formats", () => {
  it("starts every selected line, from the start of its line", () => {
    expect(show(applyMarkdownFormat(at("規則\n不可[交談\n不可]查資料"), "bulletList"))).toBe("規則\n- 不可[交談\n- 不可]查資料");
    expect(show(applyMarkdownFormat(at("甲\n[乙\n丙]"), "numberedList"))).toBe("甲\n1. [乙\n2. 丙]");
    expect(show(applyMarkdownFormat(at("注|意"), "heading"))).toBe("## 注|意");
    expect(show(applyMarkdownFormat(at("[引言]"), "quote"))).toBe("> [引言]");
  });

  it("takes the mark off when every selected line already has it", () => {
    expect(show(applyMarkdownFormat(at("- [甲\n- 乙]"), "bulletList"))).toBe("[甲\n乙]");
    expect(show(applyMarkdownFormat(at("## 注|意"), "heading"))).toBe("注|意");
  });
});

describe("blocks", () => {
  it("fences the selection as code on its own lines", () => {
    expect(show(applyMarkdownFormat(at("看[int a;]吧"), "code"))).toBe("看\n```\n[int a;]\n```\n吧");
  });
});

describe("inserting", () => {
  it("puts text at the caret, on its own line, and leaves the caret after it", () => {
    expect(show(insertMarkdown(at("甲|乙"), "![圖](u.png)"))).toBe("甲\n![圖](u.png)\n|乙");
    expect(show(insertMarkdown(at("|"), "![圖](u.png)"))).toBe("![圖](u.png)\n|");
  });
});
