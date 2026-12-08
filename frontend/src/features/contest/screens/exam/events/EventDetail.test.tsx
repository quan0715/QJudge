import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EventFeedItem } from "@/core/entities/contest.entity";
import { getIntegrityEvidenceReview } from "@/infrastructure/api/repositories/exam.repository";
import { EventDetail } from "./EventDetail";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "zh-TW" } }),
}));
vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({ getIntegrityEvidenceReview: vi.fn() }));

const review = vi.mocked(getIntegrityEvidenceReview);
const event = (extra: Partial<EventFeedItem> = {}): EventFeedItem => ({
  incidentKey: "k1", eventId: "22", eventType: "mouse_leave", priority: 1, category: "violation", penalized: true,
  firstAt: "2026-07-26T08:00:00Z", lastAt: "2026-07-26T08:00:16Z", count: 2, hasEvidence: true, summary: "離開視窗",
  source: "exam_event", ...extra,
});
const occurrences = [
  { incident_id: "one", event_id: "11", first_at: "2026-07-26T08:00:00Z", last_at: "2026-07-26T08:00:06Z", duration_ms: 6000, has_evidence: true },
  { incident_id: "two", event_id: "22", first_at: "2026-07-26T08:00:10Z", last_at: "2026-07-26T08:00:16Z", duration_ms: 6000, has_evidence: true },
];

afterEach(() => vi.clearAllMocks());

it("shows the reason and marks a penalized event", () => {
  review.mockReturnValue(new Promise(() => undefined));
  render(<EventDetail contestId="c1" event={event()} />);
  expect(screen.getByText("離開視窗")).toBeVisible();
  expect(screen.getByText("logs.detail.penalized")).toBeVisible();
  expect(screen.getByText("common.yes")).toBeVisible();
});

it("lets the reviewer pick one occurrence and loads its evidence", () => {
  review.mockReturnValue(new Promise(() => undefined));
  render(<EventDetail contestId="c1" event={event({ metadata: { occurrences } })} />);
  const [first, second] = screen.getAllByRole("button", { pressed: undefined }).filter((button) => button.hasAttribute("aria-pressed"));
  expect(first).toHaveAttribute("aria-pressed", "true");
  expect(review).toHaveBeenLastCalledWith("c1", "11");
  fireEvent.click(second);
  expect(second).toHaveAttribute("aria-pressed", "true");
  expect(review).toHaveBeenLastCalledWith("c1", "22");
});

it("plays the screen and webcam clips side by side", async () => {
  review.mockResolvedValue({
    evidenceStatus: "available",
    evidenceSources: {},
    items: [
      { chunkId: "s", source: "screen_share", status: "ready", startAtMs: 1, endAtMs: 5001, byteSize: 1, codec: "", contentType: "", url: "/s.webm" },
      { chunkId: "w", source: "webcam", status: "ready", startAtMs: 1, endAtMs: 5001, byteSize: 1, codec: "", contentType: "", url: "/w.webm" },
    ],
  } as never);
  render(<EventDetail contestId="c1" event={event()} />);
  expect(await screen.findByLabelText("examWorkspace.events.screen 1/1")).toHaveAttribute("src", "/s.webm");
  expect(screen.getByLabelText("examWorkspace.events.webcam 1/1")).toHaveAttribute("src", "/w.webm");
  expect(screen.getByText("examWorkspace.events.evidence.available")).toBeVisible();
});

it("shows what was copied or pasted", () => {
  review.mockReturnValue(new Promise(() => undefined));
  render(<EventDetail contestId="c1" event={event({ eventType: "clipboard_action", metadata: { action: "paste", content: "print(1)" } })} />);
  expect(screen.getByText("print(1)")).toBeVisible();
  expect(screen.getByText("examWorkspace.events.clipboard.paste")).toBeVisible();
});

it("skips evidence for events that are not exam events", () => {
  render(<EventDetail contestId="c1" event={event({ source: "activity", eventId: undefined })} />);
  expect(review).not.toHaveBeenCalled();
});
