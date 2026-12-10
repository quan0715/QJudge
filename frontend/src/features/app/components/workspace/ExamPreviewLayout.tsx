import { Outlet } from "react-router-dom";
import { ExamPreviewDraftBridge } from "@/features/contest/components/preview/ExamPreviewDraftBridge";
import { ContestProvider } from "@/features/contest/contexts/ContestContext";
import { ExamWorkspaceShell } from "@/features/contest/components/layout/ExamWorkspaceShell";
import { ContestRuntimeNavigatorProvider } from "@/features/contest/contexts/ContestRuntimeNavigatorContext";
import { ContestJudgeQueueProvider } from "@/features/contest/contexts/ContestJudgeQueueProvider";

export default function ExamPreviewLayout() {
  return (
    <ContestProvider enableRuntimePolling={false} enableLiveMonitoring={false}>
      <ExamPreviewDraftBridge>
      <ContestRuntimeNavigatorProvider>
        <ContestJudgeQueueProvider>
          <ExamWorkspaceShell preview><Outlet /></ExamWorkspaceShell>
        </ContestJudgeQueueProvider>
      </ContestRuntimeNavigatorProvider>
      </ExamPreviewDraftBridge>
    </ContestProvider>
  );
}
