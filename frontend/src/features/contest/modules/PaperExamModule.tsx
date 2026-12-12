import type { ContestTypeModule } from "./types";
import { getAvailablePanels } from "./adminPanels";
import PaperExamAnsweringScreen from "@/features/contest/screens/paperExam/PaperExamAnsweringScreen";
import { getClassroomContestSolvePath } from "@/features/contest/domain/contestRoutePolicy";

export const paperExamContestModule: ContestTypeModule = {
  type: "paper_exam",
  student: {
    getSolveRenderer: () => () => <PaperExamAnsweringScreen />,
    getAnsweringEntryPath: (contestId, contest) => {
      const classroomId = contest?.boundClassroomId;
      if (!classroomId) {
        return "/classrooms";
      }
      return getClassroomContestSolvePath(classroomId, contestId);
    },
  },
  admin: {
    editorKind: "paper_exam",
    getAvailablePanels,
    getExportTargets: () => ["exam-question", "exam-answer", "results-csv"],
  },
};
