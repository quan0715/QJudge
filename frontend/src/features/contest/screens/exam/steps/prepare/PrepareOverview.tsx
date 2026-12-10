import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { ContestDetail, ExamPaper } from "@/core/entities/contest.entity";
import { getExamPublishIssueItems } from "@/features/contest/domain/examPublishIssues";
import { StatusIndicator } from "@/shared/ui/kit";
import { CHECK_STATUS } from "@/features/contest/constants/statusTones";
import { examStepPath } from "../../../../domain/examLifecycle";
import { ExamWorkspaceSlots } from "../../ExamWorkspaceSlots";
import { PaperStep } from "./PaperStep";
import {
  buildCodingBreakdown,
  buildCodingTiles,
  buildPaperBreakdown,
  buildPaperTiles,
  buildPrepareReadiness,
  buildPrepareSteps,
  issueQuestions,
  startCountdown,
  type SettingFocus,
} from "./prepareModel";
import { StepRow } from "./PrepareSteps";
import { RulesSummary } from "./RulesSummary";
import { ScheduleSummary } from "./ScheduleSummary";
import type { PrepareSettings } from "./usePrepareSettings";
import styles from "./PrepareOverview.module.scss";

type PrepareOverviewProps = {
  contest: ContestDetail;
  /** The paper's questions once loaded; a coding exam has none. */
  paper: ExamPaper | null;
  now: number;
  settings: PrepareSettings;
};

/** The prepare overview as one path from the paper to publishing: each step done or next, with the settings as a quick preview. */
export function PrepareOverview({ contest, paper, now, settings }: PrepareOverviewProps) {
  const { t } = useTranslation("contest");
  const navigate = useNavigate();
  const { classroomId = "" } = useParams();
  const requestStep = useContext(ExamWorkspaceSlots)?.requestStep;
  const [, setSearchParams] = useSearchParams();
  const draft = settings.draft;
  if (!draft) return null;

  const isPaper = contest.contestType === "paper_exam";
  const issues = paper ? getExamPublishIssueItems(paper.questions) : null;
  const tiles = paper ? buildPaperTiles(paper.questions, issues ?? []) : isPaper ? [] : buildCodingTiles(contest.problems ?? []);
  const breakdown = paper ? buildPaperBreakdown(paper.questions) : isPaper ? null : buildCodingBreakdown(contest.problems ?? []);
  const count = breakdown?.count ?? contest.examQuestionsCount ?? 0;
  const readiness = buildPrepareReadiness({
    contestType: contest.contestType,
    startTime: draft.startTime,
    endTime: draft.endTime,
    status: contest.status,
    questionCount: count,
    issues,
    nowMs: now,
  });
  const built = buildPrepareSteps({ questionCount: count, issueCount: issueQuestions(tiles).length, readiness, status: contest.status });
  // Until the paper loads its fixes are unknown, so the paper is not called done.
  const steps = isPaper && !paper
    ? { done: { ...built.done, paper: false }, current: "paper" as const }
    : built;
  const isDraft = contest.status === "draft";
  const openSettings = (focus?: SettingFocus) => setSearchParams((params) => {
    const next = new URLSearchParams(params);
    next.set("view", "settings");
    if (focus) next.set("focus", focus);
    else next.delete("focus");
    return next;
  });

  const compose = (questionId?: string) => {
    if (questionId && classroomId) {
      navigate(examStepPath(classroomId, contest.id, "compose") + "?edit_item=" + encodeURIComponent(questionId));
    } else if (requestStep) {
      requestStep("compose");
    } else if (classroomId) {
      navigate(examStepPath(classroomId, contest.id, "compose"));
    }
  };

  return (
    <div className={styles.page}>
      <PaperStep contestType={contest.contestType} count={count} totalScore={breakdown?.totalScore ?? 0} tiles={tiles}
        done={steps.done.paper} current={steps.current === "paper"} onCompose={compose} />
      <ScheduleSummary startTime={draft.startTime} endTime={draft.endTime} done={steps.done.schedule} current={steps.current === "schedule"}
        countdown={isDraft ? null : startCountdown(draft.startTime, now)} endsInPast={readiness.endsInPast}
        onOpen={() => openSettings("schedule")} />
      <RulesSummary draft={draft} isPaper={isPaper} done={steps.done.rules} onOpen={openSettings} />
      <StepRow index={4} title={t("examWorkspace.prepare.path.publish", "發布")} done={steps.done.publish} current={steps.current === "publish"}>
        <p className={styles.publishState}>
          {!isDraft ? (
            <StatusIndicator {...CHECK_STATUS.done}>{t("examWorkspace.prepare.path.published", "已發布")}</StatusIndicator>
          ) : readiness.canPublish ? (
            <span className={styles.meta}>{t("examWorkspace.prepare.path.notPublished", "尚未發布")}</span>
          ) : (
            <StatusIndicator {...CHECK_STATUS.warning}>{t("examWorkspace.prepare.path.needSchedule", "設定時段後才能發布")}</StatusIndicator>
          )}
        </p>
      </StepRow>

    </div>
  );
}
