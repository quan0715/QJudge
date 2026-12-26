/** The opening line of a prompt as plain text, so a row says which question it is without the markup. */
export function promptTitle(prompt?: string | null): string | undefined {
  let inFence = false;
  for (const raw of (prompt ?? "").split("\n")) {
    if (raw.trim().startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const line = raw
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^[\s>#*\-+\d.)]+/, "")
      .replace(/[*_`$]/g, "")
      .trim();
    if (line) return line.length > 80 ? line.slice(0, 80) + "…" : line;
  }
  return undefined;
}
