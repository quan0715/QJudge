import { Outlet } from "react-router-dom";
import { ContestProvider } from "@/features/contest/contexts/ContestContext";
import { StudentExamWorkspace } from "@/features/contest/components/workspace/StudentExamWorkspace";
import { ContestRuntimeNavigatorProvider } from "@/features/contest/contexts/ContestRuntimeNavigatorContext";
import { ContestJudgeQueueProvider } from "@/features/contest/contexts/ContestJudgeQueueProvider";

export default function ExamPreviewLayout() {
  return (
    <ContestProvider enableRuntimePolling={false} enableLiveMonitoring={false}>
      <ContestRuntimeNavigatorProvider>
        <ContestJudgeQueueProvider>
          <StudentExamWorkspace preview><Outlet /></StudentExamWorkspace>
        </ContestJudgeQueueProvider>
      </ContestRuntimeNavigatorProvider>
    </ContestProvider>
  );
}
