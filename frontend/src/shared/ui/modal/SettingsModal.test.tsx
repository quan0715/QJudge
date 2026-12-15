import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SettingsModal, type SettingsModalNavItem } from "./SettingsModal";

const Icon = () => null;
const baseItems: SettingsModalNavItem[] = [
  { id: "general", label: "General", icon: Icon },
  { id: "access", label: "Access", icon: Icon },
  { id: "display", label: "Display", icon: Icon },
  { id: "cheat", label: "Cheat detection", icon: Icon },
];

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollTo", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SettingsModal", () => {
  it("honours the initial page, filters hidden items and closes via Escape", () => {
    const close = vi.fn();
    render(<SettingsModal open onRequestClose={close} modalHeading="Settings"
      initialActiveId="access" navItems={[...baseItems, { id: "hidden", label: "Hidden", hidden: true, icon: Icon }]}
      renderPanel={id => <div>Panel {id}</div>} />);
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeVisible();
    expect(screen.getByText("Panel access")).toBeVisible();
    expect(screen.queryByText("Hidden")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    expect(screen.getByText("Panel display")).toBeVisible();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(close).toHaveBeenCalledOnce();
  });

  it("omits redundant navigation when the bank has a single page", () => {
    const close = vi.fn();
    render(<SettingsModal open onRequestClose={close} modalHeading="Settings"
      navItems={baseItems.slice(0, 1)} renderPanel={() => <h3>General</h3>} />);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getAllByText("General")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "關閉" }));
    expect(close).toHaveBeenCalledOnce();
  });

  it("accepts a new settings tab without changing a hook dependency array size", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const props = {
      open: true,
      onRequestClose: () => {},
      modalHeading: "Settings",
      renderPanel: () => null,
    };
    const { rerender } = render(<SettingsModal {...props} navItems={baseItems} />);

    rerender(
      <SettingsModal
        {...props}
        navItems={[...baseItems, { id: "integrity", label: "Integrity", icon: Icon }]}
      />,
    );

    expect(consoleError.mock.calls.flat().join(" ")).not.toContain(
      "The final argument passed to useMemo changed size",
    );
  });

});
