/** A text and what is selected in it; start equals end for a bare caret. */
export type MarkdownSelection = { value: string; start: number; end: number };

export type MarkdownFormat = "heading" | "bold" | "italic" | "link" | "bulletList" | "numberedList" | "quote" | "code";

const WRAPS: Partial<Record<MarkdownFormat, string>> = { bold: "**", italic: "*" };
const LINE_MARKS: Partial<Record<MarkdownFormat, (index: number) => string>> = {
  heading: () => "## ",
  bulletList: () => "- ",
  numberedList: (index) => `${index + 1}. `,
  quote: () => "> ",
};
const LINE_PATTERNS: Partial<Record<MarkdownFormat, RegExp>> = {
  heading: /^#{1,6} /,
  bulletList: /^[-*] /,
  numberedList: /^\d+\. /,
  quote: /^> ?/,
};

/** Applies a toolbar format to the selection the way a writer expects, and says what to select afterwards. */
export function applyMarkdownFormat({ value, start, end }: MarkdownSelection, format: MarkdownFormat): MarkdownSelection {
  const before = value.slice(0, start);
  const picked = value.slice(start, end);
  const after = value.slice(end);

  const wrap = WRAPS[format];
  if (wrap) {
    return { value: before + wrap + picked + wrap + after, start: start + wrap.length, end: end + wrap.length };
  }

  if (format === "link") {
    const head = before + "[" + picked + "](";
    return { value: head + "url)" + after, start: head.length, end: head.length + 3 };
  }

  if (format === "code") {
    const lead = before && !before.endsWith("\n") ? "\n" : "";
    const tail = after && !after.startsWith("\n") ? "\n" : "";
    const head = before + lead + "```\n";
    return { value: head + picked + "\n```" + tail + after, start: head.length, end: head.length + picked.length };
  }

  // Line formats work on whole lines, from the start of the first selected line to the end of the last.
  const mark = LINE_MARKS[format]!;
  const pattern = LINE_PATTERNS[format]!;
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = value.indexOf("\n", end);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(lineStart, lineEnd).split("\n");
  const removing = lines.every((line) => pattern.test(line));

  let newStart = start;
  let newEnd = end;
  let offset = lineStart;
  const changed = lines.map((line, index) => {
    const lineFrom = offset;
    offset += line.length + 1;
    const next = removing ? line.replace(pattern, "") : mark(index) + line;
    const delta = next.length - line.length;
    // A shift applies to selection ends at or after where this line begins its text.
    if (start >= lineFrom && start <= lineFrom + line.length) newStart = Math.max(lineFrom, start + delta);
    if (end > lineFrom || (end === lineFrom && start === end)) newEnd = Math.max(lineFrom, newEnd + delta);
    return next;
  });
  if (start === end) newEnd = newStart;
  return { value: value.slice(0, lineStart) + changed.join("\n") + value.slice(lineEnd), start: newStart, end: newEnd };
}

/** Puts a block, such as an image, at the caret on a line of its own, and leaves the caret after it. */
export function insertMarkdown({ value, start, end }: MarkdownSelection, text: string): MarkdownSelection {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = before && !before.endsWith("\n") ? "\n" : "";
  const head = before + lead + text + "\n";
  return { value: head + after, start: head.length, end: head.length };
}
