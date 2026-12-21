import { useExamRehearsal } from "../../../contexts/ExamRehearsal";
import { requestPracticeRetake } from "@/infrastructure/api/repositories/contestParticipants.repository";
import { ConfirmModal, useConfirmModal } from "@/shared/ui/modal";
import { useState } from "react";
import { OriginalButton } from "@/shared/ui/questionLanguage/OriginalButton";
import { useQuestionLanguage } from "@/shared/ui/questionLanguage/useQuestionLanguage";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Download } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { Button, TextLink } from "@/shared/ui/kit";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import styles from "./StudentExamPage.module.scss";
import { getClassroomContestReportPath } from "../../../domain/contestRoutePolicy";
import { canOpenStudentReport, resolveContestStudentStatus } from "../../../domain/studentExamStatus";
import { canRejoinExam, resolveStudentPrimaryAction, type StudentPrimaryAction } from "../../studentDashboard/studentDashboardState";
import { StudentExamFrame, StudentExamSection } from "./StudentExamFrame";
import { OverviewInfo } from "./OverviewInfo";
import { OverviewAnnouncements } from "./OverviewAnnouncements";
import { OverviewReportDialog } from "./OverviewReportDialog";
import { useExamDetails } from "./useExamDetails";
import { useStudentOverviewData } from "./useStudentOverviewData";

const ENTRY = {
  start: ["studentDashboard.actions.start", "開始作答"],
  resume: ["studentDashboard.actions.resume", "恢復作答"],
  answer: ["studentDashboard.actions.backToAnswering", "前往作答區"],
  restart: ["studentDashboard.actions.rejoin", "重新加入"],
} as const;

/**
 * The exam page, before, during and after the exam until results are out: when it is, what it covers,
 * and the available actions. Early results can coexist with re-entry.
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
  const language = useQuestionLanguage(contest.instructionTranslation, "instructions", contest.id);
  const description = language.fields?.description ?? contest.description;
  const data = useStudentOverviewData(contest, onRefreshContest);
  const { courseName, announcements } = useExamDetails(contest.id);
  const [proofOpen, setProofOpen] = useState(false);
  const { confirm, modalProps } = useConfirmModal();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const status = resolveContestStudentStatus(contest, data.nowMs);
  const rehearsal = useExamRehearsal();
  const base = rehearsal?.home ?? "/classrooms/" + classroomId + "/contest/" + contest.id;
  const action: StudentPrimaryAction = rehearsal && !contest.attendanceStatus?.canCheckIn
    ? { kind: "start" } : resolveStudentPrimaryAction(contest, { participant: data.participant, nowMs: data.nowMs, onSolveRoute: false });

  const practiceAttempt = !rehearsal && data.participant && contest.examStatus === "submitted" &&
    contest.individualDurationMinutes && data.nowMs < Date.parse(contest.endTime) - contest.individualDurationMinutes * 60000
    ? contest.practiceAttemptId : null;
  const practiceAgain = async () => {
    if (!practiceAttempt || busy || !await confirm({
      title: t("studentDashboard.actions.practiceTitle", "要再練習一次嗎？"),
      body: t("studentDashboard.actions.practiceBody", "上次的提交會封存，成績報告將改用新一輪的紀錄。按「開始作答」後才會計時。"),
      confirmLabel: t("studentDashboard.actions.practice", "再次練習"),
      cancelLabel: t("button.cancel", "取消"),
    })) return;
    setBusy(true);
    setFailed(false);
    try {
      await requestPracticeRetake(contest.id, practiceAttempt);
      if (onRefreshContest) await onRefreshContest();
      else window.location.reload();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const syncCoding = contest.contestType === "coding" && !contest.individualDurationMinutes;
  const codingStart = syncCoding || !!contest.individualDurationMinutes;
  const resumePatrol = syncCoding && contest.attendancePatrol && action.kind === "resume";

  const run = (next: StudentPrimaryAction) => {
    if (next.kind === "attendance") navigate(base + "/attendance/scan?purpose=" + next.purpose);
    else if (next.kind === "answer") navigate(base + "/solve");
    else onStartExam?.();
  };

  const waiting = action.kind === "attendance" && contest.attendanceProctorOnly;
  const rejoin = action.kind === "restart" ||
    (action.kind === "attendance" && data.participant && !rehearsal && canRejoinExam(contest, data.nowMs));
  let scheduleAction = null;
  if (canOpenStudentReport(contest) && classroomId && (action.kind !== "attendance" || waiting)) {
    scheduleAction = (
      <TextLink onClick={() => navigate(getClassroomContestReportPath(classroomId, contest.id))} icon={<ArrowRight aria-hidden="true" />}>
        {t("studentWorkspace.page.openReport", "查看成績報告")}
      </TextLink>
    );
  } else if (waiting) {
    scheduleAction = <span role="status">{t(contest.examStatus === "submitted" ? "rollCall.waitOut" : "rollCall.waitIn")}</span>;
  } else if (action.kind !== "none" && action.kind !== "handIn" && action.kind !== "restart") {
    const [key, fallback] = action.kind === "attendance"
      ? action.purpose === "check_in"
        ? (["studentDashboard.attendance.checkIn", "前往簽到"] as const)
        : (["studentDashboard.attendance.checkOut", "前往簽退"] as const)
      : ENTRY[action.kind];
    scheduleAction = (codingStart && action.kind === "start") || resumePatrol
      ? <Button kind="primary" onClick={() => run(action)}>
          {resumePatrol || contest.individualDurationMinutes ? t(key, fallback) : t("patrol.enter", "進入考場")}
          <ArrowRight size={18} aria-hidden="true" />
        </Button>
      : <TextLink onClick={() => run(action)} icon={<ArrowRight aria-hidden="true" />}>{t(key, fallback)}</TextLink>;
  } else if (!rejoin && !contest.individualDurationMinutes && data.participant && contest.examStatus === "submitted") {
    scheduleAction = (
      <Button kind="ghost" onClick={() => setProofOpen(true)}>
        {t("studentWorkspace.overview.downloadProof", "下載交卷證明")}
        <Download size={16} aria-hidden="true" />
      </Button>
    );
  }

  return (
    <StudentExamFrame
      contest={contest}
      courseName={courseName}
      meta={description?.trim() || language.translated ? (
        <div className={styles.description}>
          <OriginalButton language={language} />
          {description?.trim() && <MarkdownRenderer enableMath className={styles.copy}>{description}</MarkdownRenderer>}
        </div>
      ) : undefined}
    >
      <OverviewInfo
        contest={contest}
        translatedRules={language.fields?.rules}
        status={status}
        participant={data.participant}
        action={rejoin || practiceAttempt ? (
          <>
            {scheduleAction}
            {practiceAttempt && (
              <Button kind="primary" disabled={busy} onClick={() => void practiceAgain()}>
                {t("studentDashboard.actions.practice", "再次練習")}
              </Button>
            )}
            {rejoin && <TextLink onClick={onStartExam} icon={<ArrowRight aria-hidden="true" />}>{t(...ENTRY.restart)}</TextLink>}
          </>
        ) : scheduleAction}
        preparing={!!rehearsal || (status === "upcoming" || status === "running") && !data.hasAnswerRecord}
      />
      {failed && <p role="alert">{t("studentDashboard.actions.practiceFailed", "無法重新練習，請重新整理頁面確認考試狀態。")}</p>}
      {modalProps.open && <ConfirmModal {...modalProps} />}
      {announcements.length > 0 && (
        <StudentExamSection id="announcements" title={t("studentWorkspace.overview.sections.announcements", "公告")}>
          <OverviewAnnouncements announcements={announcements} />
        </StudentExamSection>
      )}
      <OverviewReportDialog contestId={contest.id} published={false} open={proofOpen} onClose={() => setProofOpen(false)} />
    </StudentExamFrame>
  );
}
