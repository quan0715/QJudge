import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import type { ContestDetail, ExamPaper } from "@/core/entities/contest.entity";
import { getExamPublishIssueItems } from "@/features/contest/domain/examPublishIssues";
import { Button, ConfirmDialog, StatusIndicator, ToolbarDivider } from "@/shared/ui/kit";
import { CHECK_STATUS } from "@/features/contest/constants/statusTones";
import { examStepPath } from "../../../../domain/examLifecycle";
import { ExamHeaderActions, ExamWorkspaceSlots } from "../../ExamWorkspaceSlots";
import { MoreMenu, type MoreAction } from "./MoreMenu";
import { PaperStep } from "./PaperStep";
import {
  buildCodingBreakdown,
  buildCodingScoreBars,
  buildPaperBreakdown,
  buildPaperScoreBars,
  buildPrepareReadiness,
  buildPrepareSteps,
  canUnpublish,
  groupScoreBars,
  issueQuestions,
  startCountdown,
} from "./prepareModel";
import { StepRow } from "./PrepareSteps";
import { RulesStep } from "./RulesStep";
import { ScheduleStep } from "./ScheduleStep";
import { usePrepareSettings } from "./usePrepareSettings";
import styles from "./PrepareOverview.module.scss";

type PrepareOverviewProps = {
  contest: ContestDetail;
  /** The paper's questions once loaded; a coding exam has none. */
  paper: ExamPaper | null;
  now: number;
};

type OpenStep = "schedule" | "rules" | null;

/** The prepare overview as one path from the paper to publishing: each step done or next, edited where it stands. */
export function PrepareOverview({ contest, paper, now }: PrepareOverviewProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const navigate = useNavigate();
  const { classroomId = "" } = useParams();
  const requestStep = useContext(ExamWorkspaceSlots)?.requestStep;
  const settings = usePrepareSettings(contest);
  const [chosenOpen, setOpenStep] = useState<OpenStep | undefined>(undefined);
  const draft = settings.draft;
  if (!draft) return null;

  const isPaper = contest.contestType === "paper_exam";
  const issues = paper ? getExamPublishIssueItems(paper.questions) : null;
  const bars = paper ? buildPaperScoreBars(paper.questions, issues ?? []) : isPaper ? [] : buildCodingScoreBars(contest.problems ?? []);
  const groups = groupScoreBars(bars);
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
  const built = buildPrepareSteps({ questionCount: count, issueCount: issueQuestions(bars).length, readiness, status: contest.status });
  // Until the paper loads its fixes are unknown, so the paper is not called done.
  const steps = isPaper && !paper
    ? { done: { ...built.done, paper: false }, current: "paper" as const }
    : built;
  const isDraft = contest.status === "draft";
  // A missing window waits open on the step that needs it, until the teacher closes it.
  const openStep: OpenStep = chosenOpen !== undefined ? chosenOpen : steps.current === "schedule" && readiness.durationMinutes === null ? "schedule" : null;
  const toggle = (key: Exclude<OpenStep, null>) => (open: boolean) => setOpenStep(open ? key : openStep === key ? null : openStep);

  const compose = (questionId?: string) => {
    if (questionId && classroomId) {
      navigate(examStepPath(classroomId, contest.id, "compose") + "?edit_item=" + encodeURIComponent(questionId));
    } else if (requestStep) {
      requestStep("compose");
    } else if (classroomId) {
      navigate(examStepPath(classroomId, contest.id, "compose"));
    }
  };

  const more: MoreAction[] = [
    ...(contest.permissions?.canToggleStatus && canUnpublish(contest.status, draft.startTime, now)
      ? [{ key: "unpublish", label: t("examWorkspace.publish.retract", "取消發布"), disabled: settings.busy, onSelect: () => void settings.toggleStatus() }]
      : []),
    ...(contest.permissions?.canDeleteContest
      ? [{ key: "delete", label: t("examWorkspace.prepare.deleteExam", "刪除考試"), onSelect: () => void settings.deleteExam() }]
      : []),
  ];
  const saveText = settings.saveStatus === "saving" ? t("examWorkspace.publish.saving", "儲存中…")
    : settings.saveStatus === "saved" ? t("examWorkspace.publish.saved", "已儲存") : null;

  return (
    <div className={styles.page}>
      <ExamHeaderActions>
        <div className={styles.headerTools} data-flush-edge>
          {saveText && <span className={styles.headerStatus}>{saveText}</span>}
          {more.length > 0 && <><ToolbarDivider /><MoreMenu label={t("examWorkspace.prepare.path.more", "更多動作")} actions={more} /></>}
          {isDraft && (
            <>
              <ToolbarDivider />
              <div className={styles.headerPrimary}>
                <Button kind="primary" disabled={settings.busy || !readiness.canPublish || !contest.permissions?.canToggleStatus}
                  onClick={() => void settings.toggleStatus()}>
                  {t("examWorkspace.prepare.publishExam", "發布考試")}
                </Button>
              </div>
            </>
          )}
        </div>
      </ExamHeaderActions>

      {settings.error && <p role="alert" className={styles.alert}>{settings.error}</p>}
      {settings.erroredFields.length > 0 && (
        <div role="alert" className={styles.alert}>
          <span>{t("examWorkspace.saveFailed", "儲存失敗")}</span>
          <button type="button" className={styles.retry} onClick={settings.retryErrored}>{t("examWorkspace.editConfirm.retry", "重試")}</button>
        </div>
      )}

      <PaperStep contestType={contest.contestType} count={count} totalScore={breakdown?.totalScore ?? 0} bars={bars} groups={groups}
        done={steps.done.paper} current={steps.current === "paper"} onCompose={compose} />
      <ScheduleStep settings={settings} done={steps.done.schedule} current={steps.current === "schedule"}
        countdown={isDraft ? null : startCountdown(draft.startTime, now)} endsInPast={readiness.endsInPast}
        open={openStep === "schedule"} onOpenChange={toggle("schedule")} />
      <RulesStep settings={settings} isPaper={isPaper} done={steps.done.rules} open={openStep === "rules"} onOpenChange={toggle("rules")} />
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

      <ConfirmDialog
        {...settings.confirmModalProps}
        confirmLabel={settings.confirmModalProps.confirmLabel ?? tc("button.confirm")}
        cancelLabel={settings.confirmModalProps.cancelLabel ?? tc("button.cancel")}
      />
    </div>
  );
}
