import { describe, expect, it } from "vitest";

import { mapEventFeedItemDto, mapParticipantDashboardDto } from "./contestParticipant.mapper";

describe("mapEventFeedItemDto", () => {
  it("maps semantic evidence availability without exposing chunk counts", () => {
    const item = mapEventFeedItemDto({
      incident_key: "episode:one",
      event_type: "mouse_leave",
      count: 3,
      has_evidence: true,
      metadata: {
        occurrences: [
          {
            incident_id: "one",
            event_id: "11",
            first_at: "2026-07-26T08:00:00Z",
            last_at: "2026-07-26T08:00:06Z",
            duration_ms: 6_000,
            has_evidence: true,
            transitions: [],
          },
        ],
      },
    });

    expect(item.hasEvidence).toBe(true);
    expect(item.count).toBe(3);
    expect(item.metadata?.occurrences).toHaveLength(1);
    expect(item).not.toHaveProperty("evidenceCount");
  });
});

it("preserves canonical paper labels alongside the original question indexes", () => {
  const dashboard = mapParticipantDashboardDto({
    contest_type: "paper_exam",
    report: {
      question_details: [{ question_id: "part-b", index: 7, question_label: "3(b)" }],
    },
  });

  if (!("questionDetails" in dashboard.report)) throw new Error("Expected a paper report");
  expect(dashboard.report.questionDetails[0]).toMatchObject({
    questionId: "part-b", index: 7, questionLabel: "3(b)",
  });
});

it("keeps an ungraded paper answer distinct from zero points", () => {
  const dashboard = mapParticipantDashboardDto({
    contest_type: "paper_exam",
    report: { question_details: [
      { question_id: 3, score: null, answer: { text: "draft" } },
      { question_id: 4, score: 0, is_correct: false, feedback: "check units" },
    ] },
  });
  expect(dashboard.report).toMatchObject({ questionDetails: [
    { questionId: "3", score: null, answer: { text: "draft" } },
    { questionId: "4", score: 0, isCorrect: false, feedback: "check units" },
  ] });
});
