import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EventFeedItem } from "@/core/entities/contest.entity";
import { EventTimeline } from "./EventTimeline";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "zh-TW" } }),
}));
vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({
  getIntegrityEvidenceReview: vi.fn(() => new Promise(() => undefined)),
}));

const event = (extra: Partial<EventFeedItem> = {}): EventFeedItem => ({
  incidentKey: "k1", eventId: "11", eventType: "mouse_leave", priority: 1, category: "violation", penalized: false,
  firstAt: "2026-12-06T12:00:00Z", lastAt: "2026-12-06T12:00:00Z", count: 1, hasEvidence: false, summary: "",
  source: "exam_event", userName: "王小明", ...extra,
});

afterEach(() => vi.clearAllMocks());

it("lists the newest event first", () => {
  render(<EventTimeline contestId="c1" events={[
    event({ incidentKey: "old", eventType: "exam_entered", firstAt: "2026-12-06T11:00:00Z", lastAt: "2026-12-06T11:00:00Z" }),
    event({ incidentKey: "new", eventType: "mouse_leave", firstAt: "2026-12-06T12:00:00Z", lastAt: "2026-12-06T12:00:00Z" }),
  ]} />);
  const rows = screen.getAllByRole("button");
  expect(rows[0]).toHaveTextContent("logs.eventTypes.mouse_leave");
  expect(rows[1]).toHaveTextContent("logs.eventTypes.exam_entered");
});

it("shows the reason, repeat count and penalty on a row", () => {
  render(<EventTimeline contestId="c1" events={[event({ summary: "離開視窗 6 秒", count: 3, penalized: true })]} />);
  const row = screen.getByRole("button");
  expect(row).toHaveTextContent("離開視窗 6 秒");
  expect(row).toHaveTextContent("×3");
  expect(row).toHaveAttribute("data-penalized", "true");
});

it("names the student only when asked to", () => {
  const { rerender } = render(<EventTimeline contestId="c1" events={[event()]} />);
  expect(screen.queryByText("王小明")).toBeNull();
  rerender(<EventTimeline contestId="c1" events={[event()]} showStudent />);
  expect(screen.getByText("王小明")).toBeVisible();
});

it("separates days when the events span more than one", () => {
  render(<EventTimeline contestId="c1" events={[
    event({ incidentKey: "a", firstAt: "2026-12-05T04:00:00Z", lastAt: "2026-12-05T04:00:00Z" }),
    event({ incidentKey: "b", firstAt: "2026-12-06T04:00:00Z", lastAt: "2026-12-06T04:00:00Z" }),
  ]} />);
  expect(screen.getAllByRole("separator")).toHaveLength(2);
});

it("opens the event detail in a dialog and reports it", () => {
  const onModalChange = vi.fn();
  render(<EventTimeline contestId="c1" events={[event()]} onModalChange={onModalChange} />);
  fireEvent.click(screen.getByRole("button"));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("heading", { name: "logs.eventTypes.mouse_leave" })).toBeVisible();
  expect(onModalChange).toHaveBeenLastCalledWith(true);
  fireEvent.click(within(dialog).getByRole("button", { name: "button.close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(onModalChange).toHaveBeenLastCalledWith(false);
});

it("says so when there are no events", () => {
  render(<EventTimeline contestId="c1" events={[]} />);
  expect(screen.getByText("examWorkspace.students.timelineEmpty")).toBeVisible();
});
