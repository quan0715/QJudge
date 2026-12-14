import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { QuestionEditorFrame, type QuestionEditorFrameProps } from "./QuestionEditorFrame";
import { QuestionTitleInput } from "./QuestionTitleInput";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string, values?: Record<string, string>) =>
      fallback.replace(/\{\{(\w+)\}\}/g, (_, key) => values?.[key] ?? ""),
  }),
}));

const tabs: QuestionEditorFrameProps["tabs"] = [
  { id: "grading", content: <p>grading body</p> },
  { id: "content", content: <p>content body</p> },
];

function renderFrame(props: Partial<QuestionEditorFrameProps> = {}, search = "") {
  return render(
    <MemoryRouter initialEntries={[`/compose${search}`]}>
      <QuestionEditorFrame label="2." tabs={tabs} {...props} />
    </MemoryRouter>,
  );
}

describe("QuestionEditorFrame", () => {
  it("edits the title right in the header", () => {
    const onChange = vi.fn();
    renderFrame({
      title: <QuestionTitleInput label="題組標題" value="Shared task" onChange={onChange} />,
    });
    const heading = screen.getByRole("heading", { level: 1 });
    const input = within(heading).getByRole("textbox", { name: "題組標題" });
    expect(input).toHaveValue("Shared task");
    fireEvent.change(input, { target: { value: "Renamed" } });
    expect(onChange).toHaveBeenCalledWith("Renamed");
  });

  it("puts the type picker beside the number instead of a type name", () => {
    renderFrame({ typeLabel: undefined, typeControl: <button type="button">單選題</button> });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^2\.$/);
    expect(screen.getByRole("button", { name: "單選題" })).toBeInTheDocument();
  });

  it("renders only the tabs it is given, in fixed order", () => {
    renderFrame();
    expect(screen.getByRole("tablist")).toHaveAttribute("data-variant", "slash");
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["題目", "評分"]);
    expect(screen.queryByRole("tab", { name: "設定" })).toBeNull();
  });

  it("shows the tab from edit_tab and switches on click", () => {
    renderFrame({}, "?edit_tab=grading");
    expect(screen.getByText("grading body")).toBeInTheDocument();
    expect(screen.queryByText("content body")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "題目" }));
    expect(screen.getByText("content body")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "題目" })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps the footer visible on every tab", () => {
    renderFrame({ footer: <p>save panel</p> });
    expect(screen.getByText("save panel")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "評分" }));
    expect(screen.getByText("save panel")).toBeInTheDocument();
  });

  it("renders square header actions only when handlers exist", () => {
    const onDelete = vi.fn();
    renderFrame({ onDelete });
    expect(screen.queryByRole("button", { name: "複製這題" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "刪除這題" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("disables prev without a label and calls onNavigate", () => {
    const onNavigate = vi.fn();
    renderFrame({ nextLabel: "B", onNavigate });
    expect(screen.getByRole("button", { name: /上一題/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "下一題 B" }));
    expect(onNavigate).toHaveBeenCalledWith("next");
  });

  it("shows a back link for child questions", () => {
    const onBack = vi.fn();
    renderFrame({ label: "3-1", backLabel: "3.", onBack });
    fireEvent.click(screen.getByRole("button", { name: "回到 3." }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("hides the tab list when there is only one tab", () => {
    renderFrame({ tabs: [{ id: "content", content: <p>only body</p> }] });
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText("only body")).toBeInTheDocument();
  });
});
