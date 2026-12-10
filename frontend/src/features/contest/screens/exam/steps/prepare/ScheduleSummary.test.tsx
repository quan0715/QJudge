import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ExamEditGuard } from "../../ExamEditGuard";
import { ScheduleSummary } from "./ScheduleSummary";

const local = (hour: number, minute: number) => new Date(2026, 9, 27, hour, minute).toISOString();

type Extra = { startTime?: string; endTime?: string; countdown?: { days: number; hours: number; minutes: number } | null; endsInPast?: boolean; onOpen?: () => void };
const renderSummary = ({ startTime = local(13, 20), endTime = local(16, 20), countdown = null, endsInPast = false, onOpen = vi.fn() }: Extra = {}) =>
  render(<ScheduleSummary startTime={startTime} endTime={endTime} done current={false} countdown={countdown} endsInPast={endsInPast} onOpen={onOpen} />);

it("shows the window in big figures with the date and length", () => {
  renderSummary();
  expect(screen.getByText("13:20")).toBeInTheDocument();
  expect(screen.getByText("16:20")).toBeInTheDocument();
  expect(screen.getByText(/3 小時/)).toBeInTheDocument();
});

it("fills an unset window with question marks and opens the settings from it", () => {
  const onOpen = vi.fn();
  renderSummary({ startTime: "", endTime: "", onOpen });
  expect(screen.getAllByText("??:??")).toHaveLength(2);
  expect(screen.getByText(/\?\?\/\?\?/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /\?\?:\?\?/ }));
  expect(onOpen).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: /設定/ }));
  expect(onOpen).toHaveBeenCalledTimes(2);
});

it("edits nothing here", () => {
  renderSummary();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByLabelText("開始時間")).toBeNull();
});

it("shows a countdown once published", () => {
  renderSummary({ countdown: { days: 2, hours: 3, minutes: 0 } });
  expect(screen.getByText("距開考")).toBeInTheDocument();
  expect(screen.getByText("2 天 3 時")).toBeInTheDocument();
});

it("marks an end before the start in the danger tone", () => {
  renderSummary({ startTime: local(16, 20), endTime: local(13, 20) });
  expect(screen.getByText("16:20").closest("p")).toHaveAttribute("data-tone", "danger");
});

it("flags a draft window that has already ended", () => {
  const view = renderSummary();
  expect(screen.queryByRole("img", { name: "結束時間已過" })).toBeNull();
  view.unmount();
  renderSummary({ endsInPast: true });
  expect(screen.getByRole("img", { name: "結束時間已過" })).toBeVisible();
  expect(screen.getByText("13:20").closest("p")).toHaveAttribute("data-tone", "warning");
});

it("opens the settings on a started exam without counting as an edit", () => {
  const onAttempt = vi.fn();
  const onOpen = vi.fn();
  render(<ExamEditGuard active onAttempt={onAttempt}>
    <ScheduleSummary startTime={local(13, 20)} endTime={local(16, 20)} done current={false} countdown={null} endsInPast={false} onOpen={onOpen} />
  </ExamEditGuard>);
  const window = screen.getByRole("button", { name: /13:20/ });
  fireEvent.pointerDown(window);
  fireEvent.click(window);
  expect(onAttempt).not.toHaveBeenCalled();
  expect(onOpen).toHaveBeenCalled();
});
