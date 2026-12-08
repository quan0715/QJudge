import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ExamClock } from "./ExamClock";

vi.mock("react-i18next", async () => {
  const { createInstance } = await import("i18next");
  const translations = (await import("@/i18n/locales/zh-TW/contest.json")).default;
  const i18n = createInstance();
  await i18n.init({ lng: "zh-TW", resources: { "zh-TW": { contest: translations } } });
  return { useTranslation: (ns: string) => ({ t: i18n.getFixedT("zh-TW", ns) }), initReactI18next: { type: "3rdParty", init: () => {} } };
});

const exam = { status: "published" as const, startTime: "2026-12-08T09:00:00Z", endTime: "2026-12-08T11:00:00Z" };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("ticks the time left down each second and moves the progress along", () => {
  vi.setSystemTime(new Date("2026-12-08T10:00:00Z"));
  render(<ExamClock contest={exam} variant="line" />);
  expect(screen.getByText("剩 01:00:00")).toBeVisible();
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.getByText("剩 00:59:59")).toBeVisible();
});

it("counts down to an exam about to start, without a progress bar", () => {
  vi.setSystemTime(new Date("2026-12-08T08:59:30Z"));
  render(<ExamClock contest={exam} variant="line" />);
  expect(screen.getByText(/00:00:30/)).toBeVisible();
  expect(screen.queryByRole("progressbar")).toBeNull();
});

it("shows the plain ended state after the exam", () => {
  vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
  render(<ExamClock contest={exam} variant="board" />);
  expect(screen.getByText("考試已結束")).toBeVisible();
  expect(screen.queryByRole("progressbar")).toBeNull();
});

it("names its state on the collapsed rail", () => {
  vi.setSystemTime(new Date("2026-12-08T10:00:00Z"));
  render(<ExamClock contest={exam} variant="rail" />);
  expect(screen.getByRole("img", { name: "剩 01:00:00" })).toBeVisible();
});
