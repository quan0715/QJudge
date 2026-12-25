import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import SystemLayout from "./SystemLayout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) =>
      typeof fallback === "string" ? fallback : key,
  }),
}));

vi.mock("@/features/app/components/UserMenu", () => {
  const UserMenu = () => <div data-testid="user-menu" />;
  return { UserMenu, default: UserMenu };
});

const SectionProbe = () => {
  const location = useLocation();
  return <p data-testid="section-path">{location.pathname}</p>;
};

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/system" element={<SystemLayout />}>
          <Route index element={<SectionProbe />} />
          <Route path="*" element={<SectionProbe />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

const currentPath = () => screen.getByTestId("section-path").textContent;
const sideNav = () => screen.getByRole("navigation", { name: "管理導覽" });
const navLink = (name: string) => {
  const link = within(sideNav()).getByText(name).closest("a");
  if (!link) throw new Error(`no nav link for ${name}`);
  return link;
};

// The global test setup answers every media query with `matches: false` (a wide screen).
const originalMatchMedia = window.matchMedia;
const useViewport = (matchesQuery: (query: string) => boolean) => {
  window.matchMedia = ((query: string) => ({
    ...originalMatchMedia(query),
    matches: matchesQuery(query),
  })) as typeof window.matchMedia;
};

describe("SystemLayout", () => {
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it("lists the five sections in order", () => {
    renderAt("/system");

    const labels = Array.from(sideNav().querySelectorAll("a")).map((link) => link.textContent);
    expect(labels).toEqual(["概覽", "使用者", "服務狀態", "Ingress", "系統版本"]);
  });

  it("marks the current section and navigates between sections", async () => {
    renderAt("/system/ingress");
    expect(navLink("Ingress").getAttribute("aria-current")).toBe("page");
    expect(navLink("概覽").getAttribute("aria-current")).toBeNull();

    await userEvent.click(navLink("系統版本"));

    expect(currentPath()).toBe("/system/version");
    expect(navLink("系統版本").getAttribute("aria-current")).toBe("page");
    expect(navLink("Ingress").getAttribute("aria-current")).toBeNull();
  });

  it("makes every section a real link to its path", () => {
    renderAt("/system");

    const hrefs = Array.from(sideNav().querySelectorAll("a")).map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual([
      "/system",
      "/system/users",
      "/system/service-status",
      "/system/ingress",
      "/system/version",
    ]);
  });

  it("reaches and opens a section from the keyboard", async () => {
    renderAt("/system");

    const target = navLink("系統版本");
    for (let presses = 0; presses < 10 && document.activeElement !== target; presses += 1) {
      await userEvent.tab();
    }
    expect(document.activeElement).toBe(target);

    await userEvent.keyboard("{Enter}");
    expect(currentPath()).toBe("/system/version");
  });

  it("marks only the overview at /system, not every section under it", () => {
    renderAt("/system");

    expect(navLink("概覽").getAttribute("aria-current")).toBe("page");
    for (const other of ["使用者", "服務狀態", "Ingress", "系統版本"]) {
      expect(navLink(other).getAttribute("aria-current")).toBeNull();
    }
  });

  it("renders the routed section in the content area", () => {
    renderAt("/system/users");

    expect(currentPath()).toBe("/system/users");
    expect(screen.getByRole("main").contains(screen.getByTestId("section-path"))).toBe(true);
  });

  it("links the brand to the classrooms landing and names the area in the header", () => {
    renderAt("/system");

    const brand = screen.getByRole("link", { name: "QJudge" });
    expect(brand.getAttribute("href")).toBe("/classrooms");
    const header = screen.getByRole("banner");
    expect(within(header).getByText("系統管理")).toBeTruthy();
    expect(within(header).getByTestId("user-menu")).toBeTruthy();
  });

  it("keeps the current section reachable when collapsed", async () => {
    renderAt("/system/users");
    await userEvent.click(screen.getByRole("button", { name: "收合側欄" }));
    expect(within(sideNav()).getByRole("link", { name: "使用者" })).toHaveAttribute("aria-current", "page");
    await userEvent.click(screen.getByRole("button", { name: "展開側欄" }));
    expect(navLink("概覽")).toBeVisible();
  });

  it("opens mobile navigation and closes it after switching sections", async () => {
    useViewport((query) => query === "(max-width: 672px)");
    renderAt("/system/ingress");
    const open = screen.getByRole("button", { name: "開啟選單" });
    await userEvent.click(open);
    const drawer = screen.getByRole("dialog", { name: "管理導覽" });
    expect(within(drawer).getByRole("link", { name: "Ingress" })).toHaveAttribute("aria-current", "page");
    await userEvent.click(within(drawer).getByRole("link", { name: "系統版本" }));
    expect(currentPath()).toBe("/system/version");
    expect(open).toHaveAttribute("aria-expanded", "false");
  });
});
