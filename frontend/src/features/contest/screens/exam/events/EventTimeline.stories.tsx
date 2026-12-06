import type { Meta, StoryObj } from "@storybook/react";
import "@/i18n";
import "@/shared/ui/kit/tokens.scss";
import type { EventFeedItem } from "@/core/entities/contest.entity";
import { EventTimeline } from "./EventTimeline";

const at = (minute: number, day = 6) => new Date(Date.UTC(2026, 11, day, 12, minute, 5)).toISOString();
const event = (extra: Partial<EventFeedItem>): EventFeedItem => ({
  incidentKey: String(Math.random()), eventType: "exam_entered", priority: 2, category: "info", penalized: false,
  firstAt: at(0), lastAt: at(0), count: 1, hasEvidence: false, summary: "", source: "activity", userName: "王小明", ...extra,
});

const EVENTS: EventFeedItem[] = [
  event({ eventType: "exam_entered", firstAt: at(0), lastAt: at(0) }),
  event({ eventType: "screen_share_restored", firstAt: at(1), lastAt: at(1), priority: 3, category: "system" }),
  event({ eventType: "mouse_leave", priority: 1, category: "violation", penalized: true, count: 2, hasEvidence: true, source: "exam_event",
    summary: "滑鼠離開作答視窗 6.2 秒", firstAt: at(14), lastAt: at(16), userName: "李大華",
    metadata: { incident_status: "restored", occurrences: [
      { incident_id: "a", event_id: "1", first_at: at(14), last_at: at(14), duration_ms: 6200, has_evidence: true },
      { incident_id: "b", event_id: "2", first_at: at(16), last_at: at(16), duration_ms: 3100, has_evidence: true },
    ] } }),
  event({ eventType: "clipboard_action", priority: 1, category: "violation", penalized: true, firstAt: at(22), lastAt: at(22), userName: "陳怡君",
    summary: "在作答區貼上外部內容", metadata: { action: "paste", content: "for i in range(10):\n    print(i * i)", text_length: 37, line_count: 2 } }),
  event({ eventType: "concurrent_login_detected", priority: 0, category: "critical", firstAt: at(30), lastAt: at(30), userName: "林志豪",
    summary: "另一台裝置嘗試登入", metadata: { existing_device_id: "mac-7f3a", incoming_device_id: "win-22c1" } }),
  event({ eventType: "connectivity_timeout", priority: 2, firstAt: at(41), lastAt: at(41), count: 3, userName: "張雅婷" }),
];

const meta: Meta<typeof EventTimeline> = {
  title: "Contest/Exam/EventTimeline",
  component: EventTimeline,
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => (
    <div style={{ minHeight: "100vh", padding: 24, background: "var(--qj-surface)", color: "var(--qj-text)", fontFamily: "var(--qj-font)" }}><Story /></div>
  )],
};
export default meta;
type Story = StoryObj<typeof EventTimeline>;

/** The exam-wide feed in the proctor's 事件 view. */
export const ExamFeed: Story = {
  render: () => <div style={{ maxWidth: 880 }}><EventTimeline contestId="demo" events={EVENTS} showStudent /></div>,
};

/** One student's timeline, as in the answers drawer and the single-student panel. */
export const StudentTimeline: Story = {
  render: () => <div style={{ width: 340 }}><EventTimeline contestId="demo" events={EVENTS.slice(0, 4)} /></div>,
};

/** Spans two days, so the list separates them. */
export const AcrossDays: Story = {
  render: () => <div style={{ maxWidth: 880 }}>
    <EventTimeline contestId="demo" events={[...EVENTS, event({ eventType: "submit", firstAt: at(10, 5), lastAt: at(10, 5) })]} showStudent />
  </div>,
};
