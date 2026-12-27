import type { ContestProblemSummary, ContestType } from "@/core/entities/contest.entity";
import { getClassroomContestSolvePath } from "../domain/contestRoutePolicy";
import type { ContestTypeModule } from "./types";

// Looking up an entry path or export format must not load either answering screen.
const modules: Record<ContestType, ContestTypeModule> = {
  coding: {
    exportTargets: ["coding-pdf", "coding-markdown", "results-csv"],
    getAnsweringEntryPath(contestId, contest) {
      const classroomId = contest?.boundClassroomId;
      if (!classroomId) return "/classrooms";
      const first = contest.problems?.reduce<ContestProblemSummary | undefined>((earliest, problem) =>
        !earliest || (problem.order ?? 0) < (earliest.order ?? 0) ? problem : earliest,
        undefined,
      );
      const problemId = first?.problemId || first?.id;
      // Individually timed contests omit the question list before the student starts.
      return problemId || contest.individualDurationMinutes
        ? getClassroomContestSolvePath(classroomId, contestId, problemId)
        : `/classrooms/${classroomId}/contest/${contestId}`;
    },
  },
  paper_exam: {
    exportTargets: ["exam-question", "exam-answer", "results-csv"],
    getAnsweringEntryPath(contestId, contest) {
      return contest?.boundClassroomId
        ? getClassroomContestSolvePath(contest.boundClassroomId, contestId)
        : "/classrooms";
    },
  },
};

export const getContestTypeModule = (type?: ContestType | null): ContestTypeModule =>
  (type && modules[type]) || modules.coding;
