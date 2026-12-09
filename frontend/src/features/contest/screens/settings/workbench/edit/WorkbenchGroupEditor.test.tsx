import type { ReactElement } from "react";
import { fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExamPaperBlock } from "@/core/entities/contest.entity";
import { paperFixture } from "./workbenchEdit.fixture";
import type { WorkbenchEditActions } from "./WorkbenchEditScreen";
import { WorkbenchGroupEditor } from "./WorkbenchGroupEditor";
vi.mock("@/features/contest/components/questionWorkbench/ClickToEditMarkdown", () => ({
  default: ({
    value,
    onChange,
    labelText,
  }: {
    value: string;
    onChange(v: string): void;
    labelText: string;
  }) => (
    <textarea
      aria-label={labelText}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback: string, values?: Record<string, unknown>) =>
      fallback.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values?.[k] ?? "")),
  }),
}));
const render = (ui: ReactElement) => rtlRender(<MemoryRouter>{ui}</MemoryRouter>);

const base = () => ({
  block: paperFixture().blocks[1] as Extract<ExamPaperBlock, { kind: "group" }>,
  label: "第 2 題（題組）",
  childLabels: new Map([
    ["c1", "2(a)"],
    ["c2", "2(b)"],
  ]),
  locked: false,
  onOpenChild: vi.fn(),
  saveStatus: "idle" as const,
  actions: {
    saveGroup: vi.fn().mockResolvedValue(undefined),
    addChild: vi.fn().mockResolvedValue(undefined),
    saveQuestion: vi.fn().mockResolvedValue(undefined),
    duplicate: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    move: vi.fn().mockResolvedValue(undefined),
    saveToBank: vi.fn(),
    confirmDiscard: vi.fn().mockResolvedValue(true),
  } satisfies WorkbenchEditActions,
});
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    width: 240,
    height: 40,
    top: 0,
    bottom: 40,
    left: 0,
    right: 240,
    toJSON: () => ({}),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
describe("group editor", () => {
  it("lists children and opens one on click", async () => {
    const props = base();
    render(<WorkbenchGroupEditor {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /^2\(a\)/ }));
    await waitFor(() => expect(props.onOpenChild).toHaveBeenCalledWith("c1"));
    expect(screen.queryByRole("textbox", { name: "題目敘述" })).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
  });
  it("lists each child by its prompt as plain text", () => {
    const props = base();
    props.block.children[0].prompt = "**From 67 Notation to Decimal**\n\nConvert 7676.";
    render(<WorkbenchGroupEditor {...props} />);
    const row = screen.getByRole("button", { name: /^2\(a\)/ });
    expect(row).toHaveTextContent("From 67 Notation to Decimal");
    expect(row.textContent).not.toContain("**");
  });
  it("deletes the whole group from the header", () => {
    const props = base();
    render(<WorkbenchGroupEditor {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "刪除題組" }));
    expect(props.actions.remove).toHaveBeenCalledWith("g");
  });
  it("adds the chosen subquestion type", async () => {
    const props = base();
    render(<WorkbenchGroupEditor {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "新增子題" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "簡答題" }));
    expect(props.actions.addChild).toHaveBeenCalledWith("g", "short_answer");
  });
  it("keeps an empty group visible", () => {
    const props = base();
    render(
      <WorkbenchGroupEditor
        {...props}
        block={{ ...props.block, children: [] }}
      />,
    );
    expect(screen.getByText("尚無子題")).toBeTruthy();
  });
});
