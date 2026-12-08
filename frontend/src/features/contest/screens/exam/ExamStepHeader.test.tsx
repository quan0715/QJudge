import { fireEvent, render, screen } from "@testing-library/react";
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
function renderHeader(step: "compose" | "publish" | "proctor" | "grade" | "results") {
  requestStep.mockClear();
  return render(
    <MemoryRouter>
      <ExamStepHeader classroomId="c" contest={contest} step={step} requestStep={requestStep} actions={<button>匯出</button>} />
    </MemoryRouter>,
  );
}

it("titles the card with the phase and its publish status beside the phase's actions", () => {
  renderHeader("results");
  expect(screen.getByRole("heading", { level: 1, name: "成績" })).toBeVisible();
  expect(screen.getByText("已發布")).toBeVisible();
  expect(screen.getByRole("button", { name: "匯出" })).toBeVisible();
  expect(screen.queryByRole("navigation")).toBeNull();
});

it("titles both preparation steps as preparation", () => {
  renderHeader("publish");
  expect(screen.getByRole("heading", { level: 1, name: "準備" })).toBeVisible();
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
