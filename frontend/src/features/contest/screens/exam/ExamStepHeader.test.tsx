import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { ExamStepHeader } from "./ExamStepHeader";

vi.mock("react-i18next", async () => {
  const { createInstance } = await import("i18next");
  const translations = (await import("@/i18n/locales/zh-TW/contest.json")).default;
  const i18n = createInstance();
  await i18n.init({ lng: "zh-TW", resources: { "zh-TW": { contest: translations } } });
  return { useTranslation: (ns: string) => ({ t: i18n.getFixedT("zh-TW", ns) }) };
});

const contest = { id: "e", name: "期中考", status: "published" } as unknown as ContestDetail;
const requestStep = vi.fn();
function renderHeader(step: "compose" | "publish" | "proctor" | "grade" | "results", appeals = 0) {
  requestStep.mockClear();
  return render(
    <MemoryRouter>
      <ExamStepHeader classroomId="c" contest={contest} step={step} appeals={appeals} requestStep={requestStep} actions={<button>匯出</button>} />
    </MemoryRouter>,
  );
}

it("names the exam with its publish status beside its actions", () => {
  renderHeader("results");
  expect(screen.getByRole("heading", { name: "期中考" })).toBeVisible();
  expect(screen.getByText("已發布")).toBeVisible();
  expect(screen.getByRole("button", { name: "匯出" })).toBeVisible();
});

it("marks only the open step's entry among the four", () => {
  renderHeader("results");
  const entries = screen.getByRole("navigation", { name: "考試入口" });
  const links = within(entries).getAllByRole("link");
  expect(links.map((link) => link.textContent)).toEqual(["準備", "監考", "批改", "成績"]);
  expect(links.map((link) => link.getAttribute("aria-current"))).toEqual([null, null, null, "page"]);
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "/classrooms/c/contest/e/admin/publish", "/classrooms/c/contest/e/admin/proctor",
    "/classrooms/c/contest/e/admin/grade", "/classrooms/c/contest/e/admin/results",
  ]);
});

it("moves between steps through the workspace", () => {
  renderHeader("results");
  fireEvent.click(screen.getByRole("link", { name: "監考" }));
  expect(requestStep).toHaveBeenCalledWith("proctor");
});

it("renders drill-in back header without step tabs, exam title, or status tag on compose", () => {
  renderHeader("compose");
  expect(screen.queryByRole("navigation", { name: "考試入口" })).toBeNull();
  expect(screen.queryByText("期中考")).toBeNull();
  expect(screen.queryByText("已發布")).toBeNull();
  expect(screen.getByRole("heading", { name: "試卷與出題工作台" })).toBeVisible();
  const backLink = screen.getByRole("link", { name: /返回準備頁/ });
  expect(backLink).toHaveAttribute("href", "/classrooms/c/contest/e/admin/publish");
  fireEvent.click(backLink);
  expect(requestStep).toHaveBeenCalledWith("publish");
});

it("supports custom drill-in configuration for grading workbench without exam title noise", () => {
  const onBack = vi.fn();
  requestStep.mockClear();
  render(
    <MemoryRouter>
      <ExamStepHeader
        classroomId="c"
        contest={contest}
        step="grade"
        appeals={0}
        requestStep={requestStep}
        actions={null}
        drill={{
          backTo: "/classrooms/c/contest/e/admin/grade",
          backLabel: "返回批改頁",
          contextLabel: "批改工作台",
          onBack,
        }}
      />
    </MemoryRouter>,
  );
  expect(screen.queryByRole("navigation", { name: "考試入口" })).toBeNull();
  expect(screen.queryByText("期中考")).toBeNull();
  expect(screen.queryByText("已發布")).toBeNull();
  expect(screen.getByRole("heading", { name: "批改工作台" })).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: /返回批改頁/ }));
  expect(onBack).toHaveBeenCalledOnce();
});

it("keeps the 4-tab layout without sub-phase switcher on publish", () => {
  renderHeader("publish");
  const entries = screen.getByRole("navigation", { name: "考試入口" });
  expect(within(entries).getByRole("link", { name: "準備" })).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("navigation", { name: "準備" })).toBeNull();
  expect(screen.queryByRole("link", { name: "準備總覽" })).toBeNull();
});

it("counts the appeals waiting on grading", () => {
  renderHeader("results", 2);
  expect(screen.getByRole("link", { name: /批改/ })).toHaveTextContent("申訴 2");
});
