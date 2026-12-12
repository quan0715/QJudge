import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SplitView } from "./SplitView";

const view = (props: Partial<Parameters<typeof SplitView>[0]> = {}) =>
  render(
    <SplitView label="調整題目區寬度" storageKey="test-split" start={<p>題目</p>} end={<p>作答</p>} {...props} />,
  );

// The shared test setup stubs localStorage with no-ops; give this suite one that remembers.
beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("SplitView", () => {
  it("shows both sides with a separator between them, half and half to start", () => {
    view();
    expect(screen.getByText("題目")).toBeInTheDocument();
    expect(screen.getByText("作答")).toBeInTheDocument();
    const handle = screen.getByRole("separator", { name: "調整題目區寬度" });
    expect(handle).toHaveAttribute("aria-valuenow", "50");
  });

  it("moves the separator with the arrow keys within its limits", () => {
    view({ minRatio: 0.3, maxRatio: 0.6 });
    const handle = screen.getByRole("separator", { name: "調整題目區寬度" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "52");
    fireEvent.keyDown(handle, { key: "End" });
    expect(handle).toHaveAttribute("aria-valuenow", "60");
    fireEvent.keyDown(handle, { key: "Home" });
    expect(handle).toHaveAttribute("aria-valuenow", "30");
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(handle).toHaveAttribute("aria-valuenow", "30");
  });

  it("drags the separator to a new share of the width", () => {
    view();
    const handle = screen.getByRole("separator", { name: "調整題目區寬度" });
    const root = handle.parentElement as HTMLElement;
    root.getBoundingClientRect = () => ({ left: 100, width: 1000, right: 1100, top: 0, bottom: 0, height: 0, x: 100, y: 0, toJSON() {} });
    fireEvent.pointerDown(handle, { clientX: 600 });
    fireEvent.pointerMove(document, { clientX: 400 });
    fireEvent.pointerUp(document);
    expect(handle).toHaveAttribute("aria-valuenow", "30");
  });

  it("keeps the share for the next visit", () => {
    const { unmount } = view();
    fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowRight" });
    unmount();
    view();
    expect(screen.getByRole("separator")).toHaveAttribute("aria-valuenow", "52");
  });
});

describe("SplitView stacked", () => {
  const stacked = (props: Partial<Parameters<typeof SplitView>[0]> = {}) =>
    render(
      <SplitView orientation="vertical" label="調整測試區高度" storageKey="test-rows" defaultRatio={0.6}
        start={<p>編輯器</p>} end={<p>測試區</p>} {...props} />,
    );

  it("splits top and bottom, and says the separator is horizontal", () => {
    stacked();
    const handle = screen.getByRole("separator", { name: "調整測試區高度" });
    expect(handle).toHaveAttribute("aria-orientation", "horizontal");
    expect(handle).toHaveAttribute("aria-valuenow", "60");
  });

  it("moves with the up and down arrows, and ignores left and right", () => {
    stacked();
    const handle = screen.getByRole("separator");
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(handle).toHaveAttribute("aria-valuenow", "62");
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(handle).toHaveAttribute("aria-valuenow", "58");
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "58");
  });

  it("drags by the pointer's height within the box", () => {
    stacked();
    const handle = screen.getByRole("separator");
    const root = handle.parentElement as HTMLElement;
    root.getBoundingClientRect = () => ({ left: 0, width: 800, right: 800, top: 100, bottom: 600, height: 500, x: 0, y: 100, toJSON() {} });
    fireEvent.pointerDown(handle, { clientY: 400 });
    fireEvent.pointerMove(document, { clientY: 300 });
    fireEvent.pointerUp(document);
    expect(handle).toHaveAttribute("aria-valuenow", "40");
  });
});
