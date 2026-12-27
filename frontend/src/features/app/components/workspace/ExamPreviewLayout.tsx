import { useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";
import type { AttendancePurpose } from "@/core/entities/contest.entity";
import { PageLoading } from "@/shared/ui/PageLoading";
import ContestContext, { useContest } from "@/features/contest/contexts/ContestContext";
import { ContestProvider } from "@/features/contest/contexts/ContestProvider";
import { ExamRehearsal } from "@/features/contest/contexts/ExamRehearsal";
import { rehearsalContest } from "@/features/contest/domain/rehearsal";
import { getExamPreviewPath } from "@/features/contest/domain/contestRoutePolicy";
import { StudentExamWorkspace } from "@/features/contest/components/workspace/StudentExamWorkspace";
import { ContestRuntimeNavigatorProvider } from "@/features/contest/contexts/ContestRuntimeNavigatorContext";
import { ContestJudgeQueueProvider } from "@/features/contest/contexts/ContestJudgeQueueProvider";
import { isContestManagerScopeRole } from "@/core/entities/contest.entity";

export default function ExamPreviewLayout() {
  const { contestId } = useParams();
  return <RehearsalSession key={contestId} />;
}

function RehearsalSession() {
  const { classroomId = "", contestId = "" } = useParams();
  const [attendance, recordAttendance] = useState<AttendancePurpose | null>(null);
  const home = getExamPreviewPath(classroomId, contestId);
  return (
    <ExamRehearsal.Provider value={{ home, attendance, recordAttendance }}>
      <ContestProvider enableRuntimePolling={false} enableLiveMonitoring={false}>
        <RehearsalContent home={home} attendance={attendance} />
      </ContestProvider>
    </ExamRehearsal.Provider>
  );
}

function RehearsalContent({ home, attendance }: { home: string; attendance: AttendancePurpose | null }) {
  const { t } = useTranslation("contest");
  const location = useLocation();
  const navigate = useNavigate();
  const source = useContest();
  const solving = location.pathname.replace(/\/$/, "") === home + "/solve";
  if (source.loading) return <PageLoading fullScreen />;
  if (!source.contest || !isContestManagerScopeRole(source.contest.currentUserRole)) {
    return <p role="alert">{source.error || t("error.cannotViewProblem")}</p>;
  }
  return (
    <TrialData key={solving ? "answer" : "entry"} solving={solving} attendance={attendance}>
      {solving ? (
        <ContestRuntimeNavigatorProvider>
          <ContestJudgeQueueProvider>
            <StudentExamWorkspace preview><Outlet /></StudentExamWorkspace>
          </ContestJudgeQueueProvider>
        </ContestRuntimeNavigatorProvider>
      ) : (
        <Outlet context={{ onStartExam: () => navigate(home + "/welcome") }} />
      )}
    </TrialData>
  );
}

function TrialData({ solving, attendance, children }: {
  solving: boolean;
  attendance: AttendancePurpose | null;
  children: ReactNode;
}) {
  const source = useContest();
  const [start] = useState(() => solving ? Date.now() : null);
  const contest = useMemo(() => source.contest && rehearsalContest(source.contest, start, attendance),
    [source.contest, start, attendance]);
  return <ContestContext.Provider value={{ ...source, contest, scoreboardData: null }}>{children}</ContestContext.Provider>;
}
