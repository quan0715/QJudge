import { expect, type Locator } from "@playwright/test";

/** Measure visible, stacked field/help pairs after fonts and layout settle. */
export async function fieldSpacingIssues(scope: Locator) {
  return scope.evaluate(async (root) => {
    await document.fonts.ready;
    const errors: string[] = [];
    let pairs = 0;
    const columns: { name: string; label: DOMRect; control: DOMRect; hint?: DOMRect }[] = [];
    // beta.14 Dropdown has a span label and a separate sibling hint.
    const fields = root.querySelectorAll(
      '[data-pt-field], [data-spacing-field], div:has(> span[id$="-label"]):has(> button[aria-haspopup="menu"])',
    );
    for (const field of fields) {
      const label = field.querySelector('label, [data-spacing-label], :scope > span[id$="-label"]');
      const control = field.querySelector("[data-size], button[aria-haspopup], textarea, select, input:not([type=hidden])");
      const hint = field.querySelector("p, small") ?? field.parentElement?.querySelector(":scope > small");
      if (!label || !control || label.getBoundingClientRect().height <= 1 || !control.getClientRects().length) continue;
      columns.push({
        name: label.textContent?.trim() || control.id,
        label: label.getBoundingClientRect(),
        control: control.getBoundingClientRect(),
        hint: hint?.getBoundingClientRect(),
      });
    }
    for (const [i, a] of columns.entries()) {
      for (const b of columns.slice(i + 1)) {
        // Only compare adjacent columns on the same line, never stacked mobile fields.
        if (Math.abs(a.label.top - b.label.top) > 1 ||
            (a.control.right > b.control.left && b.control.right > a.control.left)) continue;
        pairs++;
        const compare = (part: string, x: number, y: number) => {
          if (Math.abs(x - y) > 1) errors.push(a.name + " / " + b.name + " " + part + ": " + x + " vs " + y + "px");
        };
        compare("control top", a.control.top, b.control.top);
        compare("control height", a.control.height, b.control.height);
        if (a.hint && b.hint) compare("hint top", a.hint.top, b.hint.top);
      }
    }
    for (const field of root.querySelectorAll("textarea[aria-describedby], input[aria-describedby], button[aria-haspopup][aria-describedby]")) {
      if (!field.getClientRects().length) continue;
      const rect = field.getBoundingClientRect();
      for (const id of field.getAttribute("aria-describedby")!.split(/\s+/)) {
        const help = document.getElementById(id);
        if (!help) {
          errors.push("Missing description #" + id);
          continue;
        }
        const box = help.getBoundingClientRect();
        // Exclude screen-reader text, descriptions above the field and side-by-side layouts.
        if (box.height <= 1 || box.top < rect.top || box.right <= rect.left || box.left >= rect.right) continue;
        pairs++;
        const min = field.matches("textarea") ? 8 : 4;
        const gap = box.top - rect.bottom;
        if (gap < min - 0.5) errors.push((field.id || field.tagName) + " → #" + id + ": " + gap.toFixed(1) + "px < " + min + "px");
      }
    }
    return pairs || errors.length ? errors : ["No visible field/help pairs"];
  });
}

export async function checkFieldSpacing(scope: Locator) {
  await expect.poll(() => fieldSpacingIssues(scope)).toEqual([]);
}
