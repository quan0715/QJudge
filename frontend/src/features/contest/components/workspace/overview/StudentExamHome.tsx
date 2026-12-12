import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowRight } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { Button } from "@/shared/ui/kit";
import { getContestAnnouncements } from "@/infrastructure/api/repositories";
import { getClassroomContestReportPath } from "../../../domain/contestRoutePolicy";
import { canOpenStudentReport, resolveContestStudentStatus } from "../../../domain/studentExamStatus";
import { resolveStudentPrimaryAction, type StudentPrimaryAction } from "../../studentDashboard/studentDashboardState";
import { ExamClock } from "../StudentExamSidebar";
import { StudentExamFrame, StudentExamSection } from "./StudentExamFrame";
import { OverviewInfo } from "./OverviewInfo";
import { OverviewAnnouncements } from "./OverviewAnnouncements";
import { OverviewReportDialog } from "./OverviewReportDialog";
import { useStudentOverviewData } from "./useStudentOverviewData";

const ENTRY = {
  start: ["studentDashboard.actions.start", "開始作答"],
  resume: ["studentDashboard.actions.resume", "恢復作答"],
  answer: ["studentDashboard.actions.backToAnswering", "前往作答區"],
  restart: ["studentDashboard.actions.rejoin", "重新加入"],
} as const;

/**
 * The exam page, before, during and after the exam until results are out: when it is, what it covers,
 * and the one way in. Once the results are published its main button opens the report.
 */
export function StudentExamHome({
  contest,
  onStartExam,
  onRefreshContest,
}: {
  contest: ContestDetail;
  onStartExam?: () => void;
  onRefreshContest?: () => Promise<void>;
}) {
  const { t } = useTranslation("contest");
  const navigate = useNavigate();
  const { classroomId } = useParams();
  const data = useStudentOverviewData(contest, onRefreshContest);
  const { user } = useAuth();
  const { data: announcements = [] } = useQuery({
    queryKey: ["examWorkspaceAnnouncements", contest.id, user?.id],
    queryFn: () => getContestAnnouncements(contest.id),
  });
  const [proofOpen, setProofOpen] = useState(false);
  const status = resolveContestStudentStatus(contest, data.nowMs);
  const base = "/classrooms/" + classroomId + "/contest/" + contest.id;
  const action = resolveStudentPrimaryAction(contest, { participant: data.participant, nowMs: data.nowMs, onSolveRoute: false });

  const run = (next: StudentPrimaryAction) => {
    if (next.kind === "attendance") navigate(base + "/attendance/scan?purpose=" + next.purpose);
    else if (next.kind === "answer") navigate(base + "/solve");
    else onStartExam?.();
  };

  let actions = null;
  if (canOpenStudentReport(contest) && classroomId) {
    actions = (
      <Button kind="primary" onClick={() => navigate(getClassroomContestReportPath(classroomId, contest.id))}>
        {t("studentWorkspace.page.openReport", "查看成績報告")}
        <ArrowRight size={16} aria-hidden="true" />
      </Button>
    );
  } else if (action.kind !== "none" && action.kind !== "handIn") {
    const [key, fallback] =
      action.kind === "attendance"
        ? action.purpose === "check_in"
          ? (["studentDashboard.attendance.checkIn", "前往簽到"] as const)
          : (["studentDashboard.attendance.checkOut", "前往簽退"] as const)
        : ENTRY[action.kind];
    actions = (
      <Button kind="primary" onClick={() => run(action)}>
        {t(key, fallback)}
        <ArrowRight size={16} aria-hidden="true" />
      </Button>
    );
  } else if (!contest.individualDurationMinutes && data.participant && contest.examStatus === "submitted") {
    actions = <Button onClick={() => setProofOpen(true)}>{t("studentWorkspace.overview.downloadProof", "下載交卷證明")}</Button>;
  }

  const waiting = contest.individualDurationMinutes && !contest.startedAt && !contest.deadlineAt;
  const clock =
    !waiting && status === "upcoming"
      ? { label: t("studentWorkspace.page.startsIn", "距離開考"), node: <ExamClock contest={contest} preview={false} variant="overview" /> }
      : !waiting && status === "running"
        ? { label: t("studentWorkspace.page.timeLeft", "剩餘時間"), node: <ExamClock contest={contest} preview={false} variant="overview" /> }
        : undefined;

  return (
    <StudentExamFrame contest={contest} status={status} actions={actions}>
      <OverviewInfo contest={contest} participant={data.participant} clock={clock} />
      {announcements.length > 0 && (
        <StudentExamSection id="announcements" title={t("studentWorkspace.overview.sections.announcements", "公告")}>
          <OverviewAnnouncements announcements={announcements} />
        </StudentExamSection>
      )}
      <OverviewReportDialog contestId={contest.id} published={false} open={proofOpen} onClose={() => setProofOpen(false)} />
    </StudentExamFrame>
  );
}
