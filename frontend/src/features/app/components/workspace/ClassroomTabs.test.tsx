import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClassroomTabs } from "./ClassroomTabs";

const mediaMock = vi.hoisted(() => ({ narrow: false }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback ?? key,
  }),
}));

vi.mock("@/shared/hooks/useMediaQuery", () => ({
  useMediaQuery: () => mediaMock.narrow,
}));

const LocationProbe = () => {
  const loc = useLocation();
  return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>;
};

const renderTabs = (
  entry = "/classrooms/c1",
  isPrivileged = false,
) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <ClassroomTabs classroomId="c1" isPrivileged={isPrivileged} />
      <LocationProbe />
    </MemoryRouter>,
  );

describe("ClassroomTabs", () => {
  beforeEach(() => {
    mediaMock.narrow = false;
  });

  it("shows student tabs without gradebook or settings gear", () => {
    renderTabs("/classrooms/c1", false);
    expect(screen.getByRole("link", { name: "考試" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "公告" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "成員" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "成績總表" })).toBeNull();
    expect(screen.queryByTestId("classroom-settings-gear")).toBeNull();
  });

  it("shows gradebook and settings gear for teachers", () => {
    renderTabs("/classrooms/c1", true);
    expect(screen.getByRole("link", { name: "考試" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "公告" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "成員" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "成績總表" })).toBeInTheDocument();
    expect(screen.getByTestId("classroom-settings-gear")).toBeInTheDocument();
  });

  it("marks 考試 current when no panel param or ?panel=overview", () => {
    const first = renderTabs("/classrooms/c1", false);
    expect(screen.getByRole("link", { name: "考試" })).toHaveAttribute("aria-current", "page");
    first.unmount();

    renderTabs("/classrooms/c1?panel=overview", false);
    expect(screen.getByRole("link", { name: "考試" })).toHaveAttribute("aria-current", "page");
  });

  it("navigates to ?panel=announcements when clicking 公告", () => {
    renderTabs("/classrooms/c1", false);
    fireEvent.click(screen.getByRole("link", { name: "公告" }));
    expect(screen.getByTestId("loc")).toHaveTextContent("/classrooms/c1?panel=announcements");
    expect(screen.getByRole("link", { name: "公告" })).toHaveAttribute("aria-current", "page");
  });

  it("gear adds classroomSettings=1 while keeping the current panel", () => {
    renderTabs("/classrooms/c1?panel=gradebook", true);
    fireEvent.click(screen.getByTestId("classroom-settings-gear"));
    expect(screen.getByTestId("loc")).toHaveTextContent(
      "/classrooms/c1?panel=gradebook&classroomSettings=1",
    );
  });

  it("collapses tabs and settings into an overflow menu in the same bar on narrow widths", () => {
    mediaMock.narrow = true;
    renderTabs("/classrooms/c1", true);
    expect(screen.queryByRole("link", { name: "考試" })).toBeNull();
    expect(screen.queryByTestId("classroom-settings-gear")).toBeNull();
    const menuBtn = screen.getByRole("button", { name: "教室分頁" });
    fireEvent.click(menuBtn);
    const menu = screen.getByRole("menu", { hidden: true });
    expect(within(menu).getByText("考試")).toBeInTheDocument();
    expect(within(menu).getByText("公告")).toBeInTheDocument();
    expect(within(menu).getByText("成員")).toBeInTheDocument();
    expect(within(menu).getByText("成績總表")).toBeInTheDocument();
    expect(within(menu).getByText("設定")).toBeInTheDocument();
    fireEvent.click(within(menu).getByText("公告"));
    expect(screen.getByTestId("loc")).toHaveTextContent("/classrooms/c1?panel=announcements");
    fireEvent.click(menuBtn);
    fireEvent.click(within(screen.getByRole("menu", { hidden: true })).getByText("設定"));
    expect(screen.getByTestId("loc")).toHaveTextContent(
      "/classrooms/c1?panel=announcements&classroomSettings=1",
    );
  });
});
