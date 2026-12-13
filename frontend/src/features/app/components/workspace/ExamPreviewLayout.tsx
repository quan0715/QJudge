import { useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";
import type { AttendancePurpose } from "@/core/entities/contest.entity";
import { PageLoading } from "@/shared/ui/PageLoading";
import { FlushToolbar, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import { exitFullscreen, isFullscreen } from "@/infrastructure/browser/fullscreen";
import ContestContext, { ContestProvider, useContest } from "@/features/contest/contexts/ContestContext";
import { ExamRehearsal } from "@/features/contest/contexts/ExamRehearsal";
import { rehearsalContest } from "@/features/contest/domain/rehearsal";
import { getClassroomContestAdminPath, getExamPreviewPath } from "@/features/contest/domain/contestRoutePolicy";
import { StudentExamWorkspace } from "@/features/contest/components/workspace/StudentExamWorkspace";
import { ContestRuntimeNavigatorProvider } from "@/features/contest/contexts/ContestRuntimeNavigatorContext";
import { ContestJudgeQueueProvider } from "@/features/contest/contexts/ContestJudgeQueueProvider";
import styles from "./ExamPreviewLayout.module.scss";

export default function ExamPreviewLayout() {
  const { contestId } = useParams();
  return (
    <ContestProvider key={contestId} enableRuntimePolling={false} enableLiveMonitoring={false}>
      <RehearsalSession />
    </ContestProvider>
  );
}

function RehearsalSession() {
  const { t } = useTranslation("contest");
  const { classroomId = "", contestId = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const source = useContest();
  const [attendance, recordAttendance] = useState<AttendancePurpose | null>(null);
  const home = getExamPreviewPath(classroomId, contestId);
  const solving = location.pathname.replace(/\/$/, "") === home + "/solve";
  if (source.loading) return <PageLoading fullScreen />;
  if (!source.contest) return <p role="alert">{source.error || t("error.cannotViewProblem")}</p>;
  const leave = () => {
    if (isFullscreen()) void exitFullscreen();
    navigate(getClassroomContestAdminPath(classroomId, contestId) + "/publish", { replace: true });
  };
  return (
    <ExamRehearsal.Provider value={{ home, attendance, recordAttendance }}>
      <TrialData key={solving ? "answer" : "entry"} solving={solving} attendance={attendance}>
        {solving ? (
          <ContestRuntimeNavigatorProvider>
            <ContestJudgeQueueProvider>
              <StudentExamWorkspace preview><Outlet /></StudentExamWorkspace>
            </ContestJudgeQueueProvider>
          </ContestRuntimeNavigatorProvider>
        ) : (
          <div className={styles.frame}>
            <FlushToolbar label={t("rehearsal.title")}>
              <span className={styles.note}>{t(location.pathname.endsWith("/attendance/scan") ? "rehearsal.scan" : "rehearsal.notice")}</span>
              <ToolbarSpacer />
              <ToolbarSegment onClick={leave}>{t("rehearsal.exit")}</ToolbarSegment>
            </FlushToolbar>
            <div className={styles.content}>
              <Outlet context={{ onStartExam: () => navigate(home + "/welcome") }} />
            </div>
          </div>
        )}
      </TrialData>
    </ExamRehearsal.Provider>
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
  return <ContestContext.Provider value={{ ...source, contest }}>{children}</ContestContext.Provider>;
}
