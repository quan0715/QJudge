import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { paperFixture } from "./workbenchEdit.fixture";
import { buildEditRailRows } from "./editRailModel";
import { WorkbenchEditRail } from "./WorkbenchEditRail";
import { ExamEditGuard } from "@/features/contest/screens/exam/ExamEditGuard";
import type { TFunction } from "i18next";

const motion = vi.hoisted(() => ({
  groups: new Map<string, (keys: string[]) => void>(),
  end: new Map<string, (type?: string) => void>(),
  start: new Map<string, () => void>(),
}));
// jsdom cannot measure animated layout; drive the Motion boundary and verify
// the rail's visible preview and persistence. Real pointer drags are browser QA.
vi.mock("motion/react", () => ({
  Reorder: {
    Group: ({
      children,
      as: Tag = "div",
      className,
      onReorder,
      "aria-label": label,
    }: {
      children: ReactNode;
      as?: "div" | "nav";
      className?: string;
      onReorder(keys: string[]): void;
      "aria-label": string;
    }) => {
      motion.groups.set(label, onReorder);
      return (
        <Tag className={className} aria-label={label}>
          {children}
        </Tag>
      );
    },
    Item: ({
      children,
      value,
      onDragEnd,
      onDragStart,
    }: {
      children: ReactNode;
      value: string;
      onDragEnd(event: { type: string }): void;
      onDragStart(): void;
    }) => {
      motion.end.set(value, (type = "pointerup") => onDragEnd({ type }));
      motion.start.set(value, onDragStart);
      return <div>{children}</div>;
    },
  },
  useDragControls: () => ({ start: vi.fn() }),
}));
const t = (key: string, fallback: string, values?: Record<string, unknown>) =>
  fallback.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values?.[k] ?? ""));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback: string, values?: Record<string, unknown>) =>
      fallback.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values?.[k] ?? "")),
  }),
}));
const base = () => ({
  title: "題目編輯",
  rows: buildEditRailRows(paperFixture(), [], t as TFunction),
  activeKey: "q1",
  issueCount: 2,
  totalScore: 20,
  onSelect: vi.fn(),
  onMove: vi.fn(),
  onAdd: vi.fn(),
  onOpenPublishCheck: vi.fn(),
});
const rowKeys = () =>
  [...document.querySelectorAll<HTMLElement>("[data-row-key]")].map(
    (node) => node.dataset.rowKey,
  );
const start = (key: string) => {
  const button = within(document.querySelector(`[data-row-key="${key}"]`) as HTMLElement).getByRole("button", { name: /拖曳排序/ });
  fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
  act(() => motion.start.get(key)!());
};
beforeEach(() => {
  motion.groups.clear();
  motion.end.clear();
  motion.start.clear();
});
describe("edit rail", () => {
  it("shows the title and question type in each selectable entry", () => {
    render(<WorkbenchEditRail {...base()} />);
    const question = screen.getByRole("button", {
      name: /^1..*單選題.*Prompt q1/,
    });
    expect(within(question).getByText("Prompt q1")).toBeVisible();
    expect(question).toHaveAttribute("aria-current", "page");
    expect(within(question).getByText("單選題")).toBeVisible();
    expect(within(question).getByText("5")).toBeVisible();
    expect(screen.getAllByRole("button", { name: /拖曳排序/ })).toHaveLength(5);
    expect(
      screen.getByRole("button", { name: /^2..*題組.*Shared task/ }),
    ).toBeVisible();
  });
  it("previews moving an entire group and saves only on release", async () => {
    const props = base();
    render(<WorkbenchEditRail {...props} />);
    start("q1");
    act(() => motion.groups.get("題目")!(["g", "q1", "q2"]));
    expect(rowKeys()).toEqual(["g", "c1", "c2", "q1", "q2"]);
    expect(props.onMove).not.toHaveBeenCalled();
    await act(async () => motion.end.get("q1")!());
    expect(props.onMove).toHaveBeenCalledExactlyOnceWith("q1", {
      zone: "top",
      refBlockId: "g",
      position: "after",
    });
  });
  it("previews and saves children only inside their existing group", async () => {
    const props = base();
    render(<WorkbenchEditRail {...props} />);
    start("c2");
    act(() => motion.groups.get("2.")!(["c2", "c1"]));
    expect(rowKeys()).toEqual(["q1", "g", "c2", "c1", "q2"]);
    expect(props.onMove).not.toHaveBeenCalled();
    await act(async () => motion.end.get("c2")!());
    expect(props.onMove).toHaveBeenCalledExactlyOnceWith("c2", {
      zone: "group",
      groupId: "g",
      refQuestionId: "c1",
      position: "before",
    });
  });
  it("does not save a drag that returns to its original position", async () => {
    const props = base();
    render(<WorkbenchEditRail {...props} />);
    start("q1");
    act(() => motion.groups.get("題目")!(["g", "q1", "q2"]));
    act(() => motion.groups.get("題目")!(["q1", "g", "q2"]));
    await act(async () => motion.end.get("q1")!());
    expect(props.onMove).not.toHaveBeenCalled();
  });
  it("keeps the preview until saving finishes and restores server order on failure", async () => {
    const props = base();
    let reject!: (error: Error) => void;
    props.onMove.mockImplementation(
      () =>
        new Promise<void>((_, rejectSave) => {
          reject = rejectSave;
        }),
    );
    render(<WorkbenchEditRail {...props} />);
    start("q1");
    act(() => motion.groups.get("題目")!(["g", "q1", "q2"]));
    act(() => motion.end.get("q1")!());
    expect(rowKeys()).toEqual(["g", "c1", "c2", "q1", "q2"]);
    await act(async () => reject(new Error("Save failed")));
    await waitFor(() =>
      expect(rowKeys()).toEqual(["q1", "g", "c1", "c2", "q2"]),
    );
  });
  it("cancels the preview without saving when the pointer is cancelled", async () => {
    const props = base();
    render(<WorkbenchEditRail {...props} />);
    start("q1");
    act(() => motion.groups.get("題目")!(["g", "q1", "q2"]));
    fireEvent.pointerCancel(document.querySelector(`[data-row-key="q1"]`)!);
    act(() => motion.end.get("q1")!("pointercancel"));
    expect(rowKeys()).toEqual(["q1", "g", "c1", "c2", "q2"]);
    await act(async () => motion.end.get("q1")!());
    expect(props.onMove).not.toHaveBeenCalled();
    start("q1");
    act(() => motion.groups.get("題目")!(["g", "q1", "q2"]));
    await act(async () => motion.end.get("q1")!());
    expect(props.onMove).toHaveBeenCalledTimes(1);
  });
  it("does not save a cancellation delivered by Motion outside the row", () => {
    const props = base();
    render(<WorkbenchEditRail {...props} />);
    act(() => motion.start.get("c2")!());
    act(() => motion.groups.get("2.")!(["c2", "c1"]));
    act(() => motion.end.get("c2")!("pointercancel"));
    expect(props.onMove).not.toHaveBeenCalled();
    expect(rowKeys()).toEqual(["q1", "g", "c1", "c2", "q2"]);
  });
  it("does not select the dragged card on release but still selects on the next click", async () => {
    const props = base();
    render(<WorkbenchEditRail {...props} />);
    start("q1");
    act(() => motion.groups.get("題目")!(["g", "q1", "q2"]));
    await act(async () => motion.end.get("q1")!());
    const card = screen.getByRole("button", { name: /^1..*Prompt q1/ });
    fireEvent.click(card, { detail: 1 });
    expect(props.onSelect).not.toHaveBeenCalled();
    fireEvent.pointerDown(card, { button: 0, pointerId: 2 });
    fireEvent.click(card, { detail: 1 });
    expect(props.onSelect).toHaveBeenCalledExactlyOnceWith("q1");
  });
  it("moves a row down with the arrow key on its drag handle", () => {
    const props = base();
    render(<WorkbenchEditRail {...props} />);
    expect(screen.queryByRole("button", { name: "下移" })).toBeNull();
    fireEvent.keyDown(screen.getAllByRole("button", { name: /拖曳排序/ })[0], { key: "ArrowDown" });
    expect(props.onMove).toHaveBeenCalledWith("q1", {
      zone: "top",
      refBlockId: "g",
      position: "after",
    });
  });
  it("shows the full score and opens the add menu from its own row", () => {
    render(<WorkbenchEditRail {...base()} />);
    expect(screen.getByText("滿分 20")).toBeVisible();
    expect(screen.queryByRole("button", { name: "格陣" })).toBeNull();
    const add = screen.getByRole("button", { name: "新增題目" });
    expect(add).toHaveAttribute("aria-haspopup", "menu");
    fireEvent.click(add);
    expect(screen.getByRole("menu", { name: "新增題目" })).toBeVisible();
  });
  it("restores focus on Escape and never adds an item when dismissed", () => {
    const props = base();
    render(<WorkbenchEditRail {...props} />);
    const trigger = screen.getByRole("button", { name: "新增題目" });
    fireEvent.click(trigger);
    const first = screen.getAllByRole("menuitem")[0];
    first.focus();
    fireEvent.keyDown(first, { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(props.onAdd).not.toHaveBeenCalled();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "題組" }));
    expect(props.onAdd).toHaveBeenCalledExactlyOnceWith({ kind: "group" });
    expect(screen.queryByRole("menu")).toBeNull();
  });
  it("labels the add button so a teacher can spot it", () => {
    render(<WorkbenchEditRail {...base()} />);
    expect(screen.getByRole("button", { name: "新增題目" })).toHaveTextContent("新增");
  });
  it("shows a publish warning that opens checks and disappears once resolved", () => {
    const props = base();
    const { rerender } = render(<WorkbenchEditRail {...props} />);
    const warning = screen.getByRole("region", { name: "發布前檢查" });
    expect(within(warning).getByText("發布前檢查 2 項")).toBeVisible();
    fireEvent.click(within(warning).getByRole("button", { name: "查看" }));
    expect(props.onOpenPublishCheck).toHaveBeenCalled();
    rerender(<WorkbenchEditRail {...props} issueCount={0} />);
    expect(screen.queryByRole("region", { name: "發布前檢查" })).toBeNull();
  });
  it("shows each question's score and a group's total on its row", () => {
    render(<WorkbenchEditRail {...base()} />);
    const row = (key: string) => document.querySelector<HTMLElement>(`[data-row-key="${key}"]`)!;
    expect(within(row("q1")).getByText("5")).toBeVisible();
    expect(within(row("g")).getByText("10")).toBeVisible();
    expect(screen.queryByText(/\d+ 題$/)).toBeNull();
    expect(screen.queryByRole("link", { name: "改用舊版考卷管理" })).toBeNull();
  });
  it("allows read-only navigation under ExamEditGuard without triggering edit confirmation", () => {
    const props = base();
    const onAttempt = vi.fn();
    render(
      <ExamEditGuard active onAttempt={onAttempt}>
        <WorkbenchEditRail {...props} />
      </ExamEditGuard>,
    );

    const listRow = screen.getByRole("button", { name: /^2..*Shared task/ });
    fireEvent.pointerDown(listRow);
    fireEvent.click(listRow);
    expect(onAttempt).not.toHaveBeenCalled();
    expect(props.onSelect).toHaveBeenCalledWith("g");

    fireEvent.keyDown(screen.getAllByRole("button", { name: /拖曳排序/ })[0], { key: "ArrowDown" });
    expect(onAttempt).toHaveBeenCalledTimes(1);


    const reviewBtn = within(screen.getByRole("region", { name: "發布前檢查" })).getByRole("button", {
      name: "查看",
    });
    fireEvent.pointerDown(reviewBtn);
    fireEvent.click(reviewBtn);
    expect(onAttempt).toHaveBeenCalledTimes(1);
    expect(props.onOpenPublishCheck).toHaveBeenCalledOnce();

    fireEvent.pointerDown(screen.getByRole("button", { name: "新增題目" }));
    expect(onAttempt).toHaveBeenCalledTimes(2);
  });
});
