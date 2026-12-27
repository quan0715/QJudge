import { describe, expect, it } from "vitest";
import {
  buildExamPaperSections,
  mapContestAnticheatConfigDto,
  mapContestDetailDto,
  mapContestParticipantDto,
  mapContestUpdateRequestToDto,
  mapScoreboardDto,
  mapExamPaperDto,
  mapExamQuestionDto,
} from "./contest.mapper";

describe("contest mapper", () => {
  it("keeps the classroom name separate from the exam title", () => {
    const contest = { id: "e", name: "期中考", bound_classroom_id: "room-1" };
    expect(mapContestDetailDto({ ...contest, bound_classroom_name: " 程式設計 ", bound_classroom_icon: "database" }))
      .toMatchObject({ name: "期中考", boundClassroomName: "程式設計", boundClassroomIcon: "database" });
    expect(mapContestDetailDto(contest).boundClassroomName).toBeNull();
  });

  it("maps whether anyone has started the exam", () => {
    const result = mapContestDetailDto({
      id: "contest-1",
      name: "Exam",
      has_exam_attempts: true,
      permissions: {},
      problems: [],
    });

    expect(result.hasExamAttempts).toBe(true);
    expect(result).not.toHaveProperty("questionEditLocked");
  });

  it("normalizes contest problem score aliases to maxScore", () => {
    const result = mapContestDetailDto({
      id: "contest-1",
      name: "Exam",
      permissions: {},
      problems: [
        {
          id: "binding-1",
          problem_id: "problem-1",
          title: "Two Sum",
          score: 100,
        },
      ],
    });

    expect(result.problems[0]).toMatchObject({ maxScore: 100 });
    expect(result.problems[0]).not.toHaveProperty("score");
  });

  describe("mapContestParticipantDto", () => {
    it("maps participant display name from profile display_name", () => {
      const result = mapContestParticipantDto({
        user_id: 1,
        username: "student1",
        display_name: "Student One",
        total_score: 0,
        joined_at: "2026-05-03T08:50:00+08:00",
        exam_status: "not_started",
        violation_count: 0,
      });

      expect(result.displayName).toBe("Student One");
      expect(result.username).toBe("student1");
    });
  });

  describe("anti-cheat config mapping", () => {
    it("maps webcamRequired from the config and from the frozen run separately", () => {
      const config = mapContestAnticheatConfigDto({
        webcam_required: true,
        integrity_run: {
          id: "run-1",
          session_state: "active",
          health: "healthy",
          participant_id: "7",
          policy_snapshot: { webcam_required: false },
          registry_snapshot: { version: "registry-1", definitions: {} },
        },
      });

      expect(config.webcamRequired).toBe(true);
      expect(config.integrityRun?.participantId).toBe(7);
      expect(config.integrityRun?.webcamRequired).toBe(false);
    });

    it("maps webcamRequired on contest detail and updates", () => {
      expect(
        mapContestDetailDto({
          id: "contest-1",
          name: "Exam",
          webcam_required: true,
          permissions: {},
          problems: [],
        }).webcamRequired,
      ).toBe(true);
      expect(mapContestUpdateRequestToDto({ webcamRequired: true })).toEqual({
        webcam_required: true,
      });
    });
  });

  describe("mapExamPaperDto", () => {
    it("maps groups, answer format, group membership, and frontend sections", () => {
      const result = mapExamPaperDto({
        groups: [
          {
            id: 7,
            contest: 3,
            title: "題組一",
            shared_stem_markdown: "已知 $f(x)=x^2$",
            order: 1,
            total_score: 12,
            created_at: "2026-05-12T09:00:00+08:00",
            updated_at: "2026-05-12T09:00:00+08:00",
          },
        ],
        questions: [
          {
            id: 11,
            contest: 3,
            question_type: "essay",
            prompt: "求極值",
            score: 6,
            order: 1,
            group_id: 7,
            order_in_group: 1,
            answer_format: "markdown_math",
          },
          {
            id: 12,
            contest: 3,
            question_type: "short_answer",
            prompt: "寫出答案",
            score: 6,
            order: 2,
            group_id: 7,
            order_in_group: 2,
            answer_format: "plain_text",
          },
          {
            id: 13,
            contest: 3,
            question_type: "single_choice",
            prompt: "獨立題",
            score: 2,
            order: 3,
          },
        ],
      });

      expect(result.groups[0]).toMatchObject({
        id: "7",
        contestId: "3",
        sharedStemMarkdown: "已知 $f(x)=x^2$",
        totalScore: 12,
      });
      expect(result.questions[0]).toMatchObject({
        id: "11",
        groupId: "7",
        orderInGroup: 1,
        answerFormat: "markdown_math",
      });
      expect(result.questions[2].answerFormat).toBe("plain_text");
      expect(result.sections).toEqual([
        {
          kind: "group",
          group: result.groups[0],
          items: [result.questions[0], result.questions[1]],
        },
        {
          kind: "flat",
          item: result.questions[2],
        },
      ]);
    });

    it("falls back to a flat section when a question references a missing group", () => {
      const question = mapExamQuestionDto({
        id: 11,
        contest: 3,
        question_type: "essay",
        prompt: "缺失題組",
        score: 6,
        order: 1,
        group_id: 99,
        answer_format: "markdown_math",
      });

      expect(buildExamPaperSections([question], [])).toEqual([
        {
          kind: "flat",
          item: question,
        },
      ]);
    });
  });
});

it("distinguishes whole class, empty selection and an unrelated patch", () => {
  for (const ids of [null, [], [4, 7]]) {
    expect(mapContestDetailDto({ id: "e", assigned_student_ids: ids }).assignedStudentIds).toEqual(ids);
    expect(mapContestUpdateRequestToDto({ assignedStudentIds: ids })).toEqual({ assigned_student_ids: ids });
  }
  expect(mapContestUpdateRequestToDto({ name: "Quiz" })).toEqual({ name: "Quiz" });
});

describe("contest transport contracts", () => {
  it("preserves explicit clears, false flags, zero revisions and empty audiences", () => {
    const patch = mapContestUpdateRequestToDto({
      name: undefined,
      expectedAssignedStudentIds: [],
      assignedStudentIds: null,
      individualDurationMinutes: null,
      expectedScheduleRevision: 0,
      resultsPublished: false,
      rules: "",
    });
    expect(patch).toStrictEqual({
      expected_assigned_student_ids: [],
      assigned_student_ids: null,
      individual_duration_minutes: null,
      expected_schedule_revision: 0,
      results_published: false,
      rules: "",
    });
  });

  it.each(["rows", "standings"] as const)("maps %s and preserves anonymous cells", (key) => {
    const cell = { status: null, tries: 1, time: null, pending: true, score: 0 };
    const row = { anonymous_name: "A02", solved_count: 1, problems: { "7": cell } };
    const scoreboard = mapScoreboardDto({
      [key]: [row],
      problems: [{ problem_id: 7, label: "A", order: 1, score: 10 }],
    });
    expect(scoreboard.problems[0]).toMatchObject({ id: "7", problemId: "7" });
    expect(scoreboard.rows[0]).toMatchObject({
      displayName: "A02", solvedCount: 1, problems: { "7": cell },
    });
  });
});
