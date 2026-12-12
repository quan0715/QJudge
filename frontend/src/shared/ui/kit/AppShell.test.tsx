import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell, AppShellMenuButton, AppShellSecondary, AppShellSidePanel } from "./AppShell";
import { useAppShellDrawer } from "./AppShellDrawerContext";
import { useAppShellSidebar } from "./AppShellSidebarContext";

function mockNarrowViewport(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("672px") ? matches : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

function DrawerNavFixture() {
  const { close } = useAppShellDrawer();
  return (
    <nav aria-label="側欄導覽">
      <button type="button" onClick={close}>
        考試列表
      </button>
    </nav>
  );
}

describe("AppShell mobile push-aside drawer", () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it("hides the hamburger trigger and aside drawer on desktop viewports", () => {
    mockNarrowViewport(false);
    render(
      <AppShell topBar={<AppShellMenuButton />} mobileDrawer={<DrawerNavFixture />}>
        <div>主內容</div>
      </AppShell>,
    );
    expect(screen.queryByRole("button", { name: "開啟選單" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "側欄導覽" })).toBeNull();
  });

  it("opens from the toolbar menu button, blurs viewport, and closes via Escape, scrim, and nav item", () => {
    mockNarrowViewport(true);
    const { container } = render(
      <AppShell topBar={<AppShellMenuButton />} mobileDrawer={<DrawerNavFixture />}>
        <div>主內容</div>
      </AppShell>,
    );

    const shell = container.firstElementChild as HTMLElement;
    const menuButton = screen.getByRole("button", { name: "開啟選單" });
    expect(shell).not.toHaveAttribute("data-drawer");

    fireEvent.click(menuButton);
    expect(shell).toHaveAttribute("data-drawer", "true");
    expect(screen.getByRole("navigation", { name: "側欄導覽" })).toBeInTheDocument();

    // Scrim click closes drawer
    fireEvent.click(screen.getByRole("button", { name: "關閉選單" }));
    expect(shell).not.toHaveAttribute("data-drawer");

    // Re-open and close with Escape
    fireEvent.click(menuButton);
    expect(shell).toHaveAttribute("data-drawer", "true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(shell).not.toHaveAttribute("data-drawer");

    // Re-open and close from a drawer item
    fireEvent.click(menuButton);
    fireEvent.click(screen.getByRole("button", { name: "考試列表" }));
    expect(shell).not.toHaveAttribute("data-drawer");
  });

  it("preserves the answer when switching between docked and mobile layouts", () => {
    mockNarrowViewport(false);
    const shell = () => <AppShell sidebar={<span>Menu</span>}><textarea aria-label="Answer" /></AppShell>;
    const view = render(shell());
    fireEvent.change(screen.getByRole("textbox", { name: "Answer" }), { target: { value: "draft" } });
    mockNarrowViewport(true);
    view.rerender(shell());
    expect(screen.getByRole("button", { name: "開啟選單" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Answer" })).toHaveValue("draft");
  });

  it("supports left-edge touch swipe to open and swipe left to close", () => {
    mockNarrowViewport(true);
    const { container } = render(
      <AppShell topBar={<AppShellMenuButton />} mobileDrawer={<DrawerNavFixture />}>
        <div>主內容</div>
      </AppShell>,
    );
    const shell = container.firstElementChild as HTMLElement;

    act(() => {
      fireEvent.touchStart(shell, { touches: [{ clientX: 10 }] });
      fireEvent.touchEnd(shell, { changedTouches: [{ clientX: 110 }] });
    });
    expect(shell).toHaveAttribute("data-drawer", "true");

    act(() => {
      fireEvent.touchStart(shell, { touches: [{ clientX: 180 }] });
      fireEvent.touchEnd(shell, { changedTouches: [{ clientX: 80 }] });
    });
    expect(shell).not.toHaveAttribute("data-drawer");
  });
});

describe("AppShell side panel", () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it("docks the side panel provided above it next to the main card", () => {
    mockNarrowViewport(false);
    render(
      <AppShellSidePanel label="AI 助教" content={<p>對話</p>}>
        <AppShell topBar={<span>頂列</span>}>
          <div>主內容</div>
        </AppShell>
      </AppShellSidePanel>,
    );
    const aside = screen.getByRole("complementary", { name: "AI 助教" });
    expect(aside).toHaveTextContent("對話");
    expect(screen.getByRole("main")).toHaveTextContent("主內容");
    expect(screen.getByRole("main").closest("[data-side-panel]")).not.toBeNull();
  });

  it("slides a panel in when it opens and keeps it, inert, until it has slid away", () => {
    mockNarrowViewport(false);
    vi.useFakeTimers();
    const shell = (content: string | null) => (
      <AppShellSidePanel label="AI 助教" content={content && <p>{content}</p>}>
        <AppShell topBar={<span>頂列</span>}>
          <div>主內容</div>
        </AppShell>
      </AppShellSidePanel>
    );
    const { rerender, container } = render(shell(null));
    rerender(shell("對話"));
    expect(screen.getByRole("complementary", { name: "AI 助教" })).toHaveAttribute("data-motion", "enter");

    rerender(shell(null));
    const closing = container.querySelector("aside[aria-label='AI 助教']");
    expect(closing).toHaveAttribute("data-motion", "exit");
    expect(closing).toHaveAttribute("inert");
    expect(container.querySelector("[data-side-panel]")).not.toBeNull();
    act(() => vi.advanceTimersByTime(240));
    expect(container.querySelector("aside[aria-label='AI 助教']")).toBeNull();
    expect(container.querySelector("[data-side-panel]")).toBeNull();
    vi.useRealTimers();
  });

  it("renders no side column when nothing is provided", () => {
    mockNarrowViewport(false);
    render(
      <AppShellSidePanel label="AI 助教" content={null}>
        <AppShell topBar={<span>頂列</span>}>
          <div>主內容</div>
        </AppShell>
      </AppShellSidePanel>,
    );
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("main").closest("[data-side-panel]")).toBeNull();
  });

  it("resizes the panel from the gutter with the keyboard and the pointer", () => {
    mockNarrowViewport(false);
    const onResize = vi.fn();
    render(
      <AppShellSidePanel label="AI 助教" content={<p>對話</p>} width={420} minWidth={320} maxWidth={640} onResize={onResize}>
        <AppShell topBar={<span>頂列</span>}>
          <div>主內容</div>
        </AppShell>
      </AppShellSidePanel>,
    );
    const handle = screen.getByRole("separator", { name: "調整面板寬度" });
    expect(handle).toHaveAttribute("aria-valuenow", "420");
    expect(screen.getByRole("complementary", { name: "AI 助教" })).toHaveStyle({ "--qj-side-panel-width": "420px" });

    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(onResize).toHaveBeenLastCalledWith(436);
    fireEvent.keyDown(handle, { key: "End" });
    expect(onResize).toHaveBeenLastCalledWith(640);

    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1440);
    fireEvent.pointerDown(handle, { clientX: 1002, pointerId: 1 });
    fireEvent.pointerMove(document, { clientX: 902, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(526);
    fireEvent.pointerMove(document, { clientX: 100, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(640);
    fireEvent.pointerUp(document, { pointerId: 1 });
    onResize.mockClear();
    fireEvent.pointerMove(document, { clientX: 902, pointerId: 1 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it("has no handle when the width is fixed", () => {
    mockNarrowViewport(false);
    render(
      <AppShellSidePanel label="AI 助教" content={<p>對話</p>}>
        <AppShell topBar={<span>頂列</span>}>
          <div>主內容</div>
        </AppShell>
      </AppShellSidePanel>,
    );
    expect(screen.queryByRole("separator")).toBeNull();
  });
});

function SidebarFixture() {
  const { collapsed } = useAppShellSidebar();
  return <a href="#prepare">{collapsed ? "1" : "準備"}</a>;
}

describe("AppShell sidebar", () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.mocked(window.localStorage.setItem).mockClear();
    vi.mocked(window.localStorage.getItem).mockReset();
  });

  it("starts collapsed under 1280px when the teacher has not chosen", () => {
    mockNarrowViewport(false);
    render(
      <AppShell topBar={null} sidebar={<SidebarFixture />} sidebarLabel="考試導覽">
        <div>主內容</div>
      </AppShell>,
    );
    expect(screen.getByRole("button", { name: "展開側欄" })).toBeInTheDocument();
  });

  it("puts the sidebar on the canvas beside the main card with a toggle in the strip", () => {
    mockNarrowViewport(false);
    vi.mocked(window.localStorage.getItem).mockReturnValue("false");
    render(
      <AppShell topBar={<span>位置</span>} sidebar={<SidebarFixture />} sidebarLabel="考試導覽">
        <div>主內容</div>
      </AppShell>,
    );
    const nav = screen.getByRole("navigation", { name: "考試導覽" });
    expect(nav).toHaveTextContent("準備");
    expect(screen.getByRole("main")).toHaveTextContent("主內容");
    expect(nav.compareDocumentPosition(screen.getByRole("main")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const toggle = screen.getByRole("button", { name: "收合側欄" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "展開側欄" })).toHaveAttribute("aria-expanded", "false");
    expect(nav).toHaveTextContent("1");
    expect(window.localStorage.setItem).toHaveBeenCalledWith("edu_sidebar_collapsed", "true");
  });

  it("keeps a compact screen collapsed without saving the choice", () => {
    mockNarrowViewport(false);
    render(
      <AppShell topBar={null} sidebar={<SidebarFixture />} sidebarLabel="考試導覽" compactSidebar>
        <div>主內容</div>
      </AppShell>,
    );
    expect(screen.getByRole("navigation", { name: "考試導覽" })).toHaveTextContent("1");
    fireEvent.click(screen.getByRole("button", { name: "展開側欄" }));
    expect(screen.getByRole("navigation", { name: "考試導覽" })).toHaveTextContent("準備");
    expect(window.localStorage.setItem).not.toHaveBeenCalledWith("edu_sidebar_collapsed", expect.anything());
  });

  it("moves the sidebar into the drawer on phones", () => {
    mockNarrowViewport(true);
    vi.mocked(window.localStorage.getItem).mockReturnValue("true");
    render(
      <AppShell topBar={<span>位置</span>} sidebar={<SidebarFixture />} sidebarLabel="考試導覽">
        <div>主內容</div>
      </AppShell>,
    );
    expect(screen.queryByRole("button", { name: "收合側欄" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "開啟選單" }));
    expect(screen.getByRole("complementary", { name: "考試導覽" })).toHaveTextContent("準備");
  });
});

describe("AppShell second-level sidebar", () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  function Workbench() {
    return (
      <div>
        <AppShellSecondary>
          <nav aria-label="題目清單">1. 第一題</nav>
        </AppShellSecondary>
        <p>編輯區</p>
      </div>
    );
  }

  it("puts a workbench's list beside the sidebar and folds the sidebar to icons", () => {
    mockNarrowViewport(false);
    render(
      <AppShell sidebar={<a href="/prepare">準備</a>}>
        <Workbench />
      </AppShell>,
    );
    const list = screen.getByRole("navigation", { name: "題目清單" });
    expect(screen.getByRole("main")).not.toContainElement(list);
    expect(screen.getByText("編輯區")).toBeVisible();
    expect(screen.getByRole("button", { name: "展開側欄" })).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the list in the page on phones and outside the shell", () => {
    mockNarrowViewport(true);
    const { unmount } = render(
      <AppShell sidebar={<a href="/prepare">準備</a>}>
        <Workbench />
      </AppShell>,
    );
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("navigation", { name: "題目清單" }));
    unmount();

    render(<Workbench />);
    expect(screen.getByRole("navigation", { name: "題目清單" })).toBeVisible();
  });
});

describe("AppShell rail", () => {
  const originalMatchMedia = window.matchMedia;
  afterEach(() => { window.matchMedia = originalMatchMedia; });

  it("renders the rail beside the card", () => {
    mockNarrowViewport(false);
    render(<AppShell sidebar="導覽" rail={<button>說明</button>}>作答</AppShell>);
    const rail = screen.getByRole("navigation", { name: "工具" });
    expect(screen.getByRole("main").compareDocumentPosition(rail) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("narrow viewport moves rail into drawer", () => {
    mockNarrowViewport(true);
    render(<AppShell sidebar="導覽" rail={<button>說明</button>}>作答</AppShell>);
    fireEvent.click(screen.getByRole("button", { name: "開啟選單" }));
    expect(screen.getByRole("complementary")).toContainElement(screen.getByRole("button", { name: "說明" }));
  });
});
