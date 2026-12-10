import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { toLocalDateTimeInput } from "@/features/contest/domain/examPublishConfig";
import { ScheduleStep } from "./ScheduleStep";
import type { PrepareSettings } from "./usePrepareSettings";

const local = (hour: number, minute: number) => new Date(2026, 9, 27, hour, minute).toISOString();

function fakeSettings(startTime = local(13, 20), endTime = local(16, 20)) {
  return {
    draft: { startTime, endTime },
    startInput: toLocalDateTimeInput(startTime),
    endInput: toLocalDateTimeInput(endTime),
    changeSchedule: vi.fn(),
    applyQuickDuration: vi.fn().mockResolvedValue(undefined),
  } as unknown as PrepareSettings;
}

function Harness({ settings, initialOpen = false, countdown = null, endsInPast = false }: {
  settings: PrepareSettings; initialOpen?: boolean; countdown?: { days: number; hours: number; minutes: number } | null; endsInPast?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  return <ScheduleStep settings={settings} current={false} done countdown={countdown} endsInPast={endsInPast} open={open} onOpenChange={setOpen} />;
}

it("shows the window in big figures with the date and length", () => {
  render(<Harness settings={fakeSettings()} />);
  expect(screen.getByText("13:20")).toBeInTheDocument();
  expect(screen.getByText("16:20")).toBeInTheDocument();
  expect(screen.getByText(/3 小時/)).toBeInTheDocument();
});

it("edits in place and applies a quick duration", () => {
  const settings = fakeSettings();
  render(<Harness settings={settings} />);
  expect(screen.queryByLabelText("開始時間")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "修改" }));
  fireEvent.change(screen.getByLabelText("開始時間"), { target: { value: "2026-10-27T14:00" } });
  expect(settings.changeSchedule).toHaveBeenCalledWith("startTime", "2026-10-27T14:00");
  fireEvent.click(screen.getByRole("button", { name: "90 分鐘" }));
  expect(settings.applyQuickDuration).toHaveBeenCalledWith(90);
  fireEvent.click(screen.getByRole("button", { name: "完成" }));
  expect(screen.queryByLabelText("開始時間")).toBeNull();
});

it("shows a countdown once published", () => {
  render(<Harness settings={fakeSettings()} countdown={{ days: 2, hours: 3, minutes: 0 }} />);
  expect(screen.getByText("距開考")).toBeInTheDocument();
  expect(screen.getByText("2 天 3 時")).toBeInTheDocument();
});

it("marks an end before the start as invalid without a duration sentence", () => {
  render(<Harness settings={fakeSettings(local(16, 20), local(13, 20))} initialOpen />);
  expect(screen.getByLabelText("結束時間")).toHaveAttribute("aria-invalid", "true");
  expect(screen.queryByText(/^共 /)).toBeNull();
});

it("says the window is unset when there is none", () => {
  render(<Harness settings={fakeSettings("", "")} />);
  expect(screen.getByText("尚未設定")).toBeInTheDocument();
});

it("flags a draft window that has already ended", () => {
  const view = render(<Harness settings={fakeSettings()} />);
  expect(screen.queryByRole("img", { name: "結束時間已過" })).toBeNull();
  view.unmount();
  render(<Harness settings={fakeSettings()} endsInPast />);
  expect(screen.getByRole("img", { name: "結束時間已過" })).toBeVisible();
  expect(screen.getByText("13:20").closest("p")).toHaveAttribute("data-tone", "warning");
});
