import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { CopilotSessionSummary } from "@copilot";
import { ChatDockHeader } from "./ChatDockHeader";

const sessions = [{ id: "a", title: "期中考出題" }, { id: "b", title: "批改第三題" }] as CopilotSessionSummary[];

function renderHeader(overrides: Partial<Parameters<typeof ChatDockHeader>[0]> = {}) {
  const props = {
    title: "期中考出題",
    sessions,
    currentSessionId: "a",
    onSelectSession: vi.fn(),
    onNewChat: vi.fn(),
    onRenameSession: vi.fn(),
    onDeleteSession: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<ChatDockHeader {...props} />);
  return props;
}

it("switches to another conversation from the title", () => {
  const props = renderHeader();
  fireEvent.pointerDown(screen.getByRole("button", { name: "期中考出題" }), { button: 0, ctrlKey: false });
  fireEvent.click(screen.getByRole("menuitem", { name: "批改第三題" }));
  expect(props.onSelectSession).toHaveBeenCalledWith("b");
});

it("starts a new conversation and closes the panel", () => {
  const props = renderHeader();
  fireEvent.click(screen.getByRole("button", { name: "新對話" }));
  fireEvent.click(screen.getByRole("button", { name: "關閉" }));
  expect(props.onNewChat).toHaveBeenCalledOnce();
  expect(props.onClose).toHaveBeenCalledOnce();
});

it("renames the conversation in place", () => {
  const props = renderHeader();
  fireEvent.pointerDown(screen.getByRole("button", { name: "對話選項" }), { button: 0, ctrlKey: false });
  fireEvent.click(screen.getByRole("menuitem", { name: "重新命名" }));
  const input = screen.getByRole("textbox", { name: "重新命名對話" });
  fireEvent.change(input, { target: { value: "期中考第二版" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(props.onRenameSession).toHaveBeenCalledWith("a", "期中考第二版");
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("deletes the conversation", () => {
  const props = renderHeader();
  fireEvent.pointerDown(screen.getByRole("button", { name: "對話選項" }), { button: 0, ctrlKey: false });
  fireEvent.click(screen.getByRole("menuitem", { name: "刪除" }));
  expect(props.onDeleteSession).toHaveBeenCalledWith("a");
});

it("hides the menu for a conversation that has not started", () => {
  renderHeader({ currentSessionId: null, title: undefined });
  expect(screen.queryByRole("button", { name: "對話選項" })).toBeNull();
  expect(screen.getByRole("button", { name: "新對話" })).toBeInTheDocument();
});

it("shows the title as plain text when there is no other conversation to switch to", () => {
  renderHeader({ sessions: [], currentSessionId: null, title: undefined });
  expect(screen.queryByRole("button", { name: "AI 助教" })).toBeNull();
  expect(screen.getByText("AI 助教")).toBeInTheDocument();
});
