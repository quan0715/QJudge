import { useExamRehearsal } from "../../../contexts/ExamRehearsal";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Download } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { Button, TextLink } from "@/shared/ui/kit";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import styles from "./StudentExamPage.module.scss";
import { getClassroom } from "@/infrastructure/api/repositories/classroom.repository";
import { getContestAnnouncements } from "@/infrastructure/api/repositories";
import { getClassroomContestReportPath } from "../../../domain/contestRoutePolicy";
import { canOpenStudentReport, resolveContestStudentStatus } from "../../../domain/studentExamStatus";
import { resolveStudentPrimaryAction, type StudentPrimaryAction } from "../../studentDashboard/studentDashboardState";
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
  const { data: courseName } = useQuery({
    queryKey: ["examCourse", classroomId, user?.id],
    enabled: Boolean(classroomId && user?.id),
    queryFn: async () => {
      const course = classroomId && await getClassroom(classroomId);
      return course ? course.name : "";
    },
    staleTime: 60_000,
    retry: false,
  });
  const { data: announcements = [] } = useQuery({
    queryKey: ["examWorkspaceAnnouncements", contest.id, user?.id],
    queryFn: () => getContestAnnouncements(contest.id),
  });
  const [proofOpen, setProofOpen] = useState(false);
  const status = resolveContestStudentStatus(contest, data.nowMs);
  const rehearsal = useExamRehearsal();
  const base = rehearsal?.home ?? "/classrooms/" + classroomId + "/contest/" + contest.id;
  const action: StudentPrimaryAction = rehearsal && !contest.attendanceStatus?.canCheckIn
    ? { kind: "start" } : resolveStudentPrimaryAction(contest, { participant: data.participant, nowMs: data.nowMs, onSolveRoute: false });

  const run = (next: StudentPrimaryAction) => {
    if (next.kind === "attendance") navigate(base + "/attendance/scan?purpose=" + next.purpose);
    else if (next.kind === "answer") navigate(base + "/solve");
    else onStartExam?.();
  };

  let scheduleAction = null;
  const waiting = action.kind === "attendance" && contest.attendanceProctorOnly;
  if (canOpenStudentReport(contest) && classroomId && (action.kind !== "attendance" || waiting)) {
    scheduleAction = {
      label: t("studentWorkspace.page.openReport", "查看成績報告"),
      onClick: () => navigate(getClassroomContestReportPath(classroomId, contest.id)),
      Icon: ArrowRight,
      link: true,
    };
  } else if (action.kind !== "none" && action.kind !== "handIn") {
    const [key, fallback] =
      action.kind === "attendance"
        ? action.purpose === "check_in"
          ? (["studentDashboard.attendance.checkIn", "前往簽到"] as const)
          : (["studentDashboard.attendance.checkOut", "前往簽退"] as const)
        : ENTRY[action.kind];
    scheduleAction = { label: t(key, fallback), onClick: () => run(action), Icon: ArrowRight, link: true };
  } else if (!contest.individualDurationMinutes && data.participant && contest.examStatus === "submitted") {
    scheduleAction = {
      label: t("studentWorkspace.overview.downloadProof", "下載交卷證明"),
      onClick: () => setProofOpen(true),
      Icon: Download,
      link: false,
    };
  }

  return (
    <StudentExamFrame
      contest={contest}
      courseName={courseName}
      meta={contest.description?.trim() ? (
        <div className={styles.description}>
          <MarkdownRenderer enableMath className={styles.copy}>{contest.description}</MarkdownRenderer>
        </div>
      ) : undefined}
    >
      <OverviewInfo
        contest={contest}
        status={status}
        participant={data.participant}
        action={waiting && !canOpenStudentReport(contest) ? <span role="status">{t(contest.examStatus === "submitted" ? "rollCall.waitOut" : "rollCall.waitIn")}</span> : scheduleAction && (scheduleAction.link ? (
          // Going somewhere next (answer, check in, report) reads as a link; the proof stays on this page.
          <TextLink onClick={scheduleAction.onClick} icon={<scheduleAction.Icon aria-hidden="true" />}>
            {scheduleAction.label}
          </TextLink>
        ) : (
          <Button kind="ghost" onClick={scheduleAction.onClick}>
            {scheduleAction.label}
            <scheduleAction.Icon size={16} aria-hidden="true" />
          </Button>
        ))}
        preparing={!!rehearsal || (status === "upcoming" || status === "running") && !data.hasAnswerRecord}
      />
      {announcements.length > 0 && (
        <StudentExamSection id="announcements" title={t("studentWorkspace.overview.sections.announcements", "公告")}>
          <OverviewAnnouncements announcements={announcements} />
        </StudentExamSection>
      )}
      <OverviewReportDialog contestId={contest.id} published={false} open={proofOpen} onClose={() => setProofOpen(false)} />
    </StudentExamFrame>
  );
}
