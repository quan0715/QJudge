import type { ContestDetail } from "@/core/entities/contest.entity";
import type { ContestTypeModule } from "./types";
import { getAvailablePanels } from "./adminPanels";
import ContestProblemScreen from "@/features/contest/screens/ContestProblemScreen";
import { getClassroomContestSolvePath } from "@/features/contest/domain/contestRoutePolicy";

const getFirstProblemId = (
  contest?: ContestDetail | null,
): string | undefined => {
  if (!contest?.problems?.length) return undefined;
  const firstProblem = [...contest.problems].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  )[0];
  return firstProblem?.problemId || firstProblem?.id;
};

export const codingContestModule: ContestTypeModule = {
  type: "coding",
  student: {
    getSolveRenderer: () => () => <ContestProblemScreen />,
    getAnsweringEntryPath: (contestId, contest) => {
      const classroomId = contest?.boundClassroomId;
      if (!classroomId) {
        return "/classrooms";
      }
      const firstProblemId = getFirstProblemId(contest);
      if (!firstProblemId && contest?.individualDurationMinutes) {
        // The pre-start response intentionally omits the question list.
        return getClassroomContestSolvePath(classroomId, contestId);
      }
      return firstProblemId
        ? getClassroomContestSolvePath(classroomId, contestId, firstProblemId)
        : `/classrooms/${classroomId}/contest/${contestId}`;
    },
  },
  admin: {
    editorKind: "coding",
    getAvailablePanels,
    getExportTargets: () => ["coding-pdf", "coding-markdown", "results-csv"],
  },
};
