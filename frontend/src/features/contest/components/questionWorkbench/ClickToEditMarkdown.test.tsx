import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ClickToEditMarkdown from "./ClickToEditMarkdown";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string, values?: Record<string, string>) =>
      fallback.replace(/\{\{(\w+)\}\}/g, (_, key) => values?.[key] ?? ""),
  }),
}));
describe("Markdown source switching", () => {
  it("shows formatted content immediately and preserves changes when toggling source", () => {
    function Field() {
      const [value, setValue] = useState("**Original answer**");
      return <ClickToEditMarkdown id="answer" labelText="詳解" value={value} onChange={setValue} />;
    }
    render(<Field />);
    expect(screen.getByText("Original answer").tagName).toBe("STRONG");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText("點擊編輯")).toBeNull();
    expect(screen.getByRole("button", { name: "編輯文字：詳解" })).toHaveAccessibleDescription("Original answer");
    fireEvent.click(screen.getByText("Original answer"));
    expect(screen.queryByRole("tablist")).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "詳解" }), { target: { value: "**Changed answer**" } });
    fireEvent.click(screen.getByRole("button", { name: "顯示排版：詳解" }));
    expect(screen.getByRole("button", { name: "編輯文字：詳解" })).toHaveFocus();
    expect(screen.getByText("Changed answer").tagName).toBe("STRONG");
    fireEvent.keyDown(screen.getByRole("button", { name: "編輯文字：詳解" }), { key: "Enter" });
    expect(screen.getByRole("textbox", { name: "詳解" })).toHaveValue("**Changed answer**");
  });
  it("renders locked content without an editing action", () => {
    render(<ClickToEditMarkdown id="stem" labelText="題幹" value="Locked stem" onChange={vi.fn()} disabled />);
    expect(screen.getByText("Locked stem")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
