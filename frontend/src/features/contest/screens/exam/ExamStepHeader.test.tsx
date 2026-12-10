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
      <ExamStepHeader contest={contest} step={step} actions={<button>匯出</button>} />
    </MemoryRouter>,
  );
}

it("titles the card with the phase and its publish status beside the phase's actions", () => {
  renderHeader("results");
  expect(screen.getByRole("heading", { level: 1, name: "測驗結果" })).toBeVisible();
  expect(screen.getByText("已發布")).toBeVisible();
  expect(screen.getByRole("button", { name: "匯出" })).toBeVisible();
  expect(screen.queryByRole("navigation")).toBeNull();
});

it("titles both preparation steps as preparation", () => {
  renderHeader("publish");
  expect(screen.getByRole("heading", { level: 1, name: "準備" })).toBeVisible();
});

it("titles question editing by its own name, with no back link", () => {
  renderHeader("compose");
  expect(screen.getByRole("heading", { level: 1, name: "題目編輯" })).toBeVisible();
  expect(screen.queryByRole("link", { name: /返回準備頁/ })).toBeNull();
});
