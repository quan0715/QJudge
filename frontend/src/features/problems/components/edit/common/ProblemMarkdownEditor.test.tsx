import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ProblemMarkdownEditor } from "./ProblemMarkdownEditor";

it("previews problem Markdown with the Edu renderer and restores the source selection", () => {
  const source = "## 範例";
  render(<ProblemMarkdownEditor label="輸出說明" hideLabel value={source} onChange={vi.fn()} />);
  const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "輸出說明" });
  field().setSelectionRange(3, 5);
  fireEvent.click(screen.getByRole("tab", { name: "預覽" }));
  expect(screen.getByRole("heading", { name: "範例" })).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "編輯" }));
  expect(field()).toHaveValue(source);
  expect([field().selectionStart, field().selectionEnd]).toEqual([3, 5]);
});
