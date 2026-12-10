import { useQuestionTypeLabel, type QuestionKind } from "@/shared/ui/questionType";
import { useContext, useEffect, useState } from "react";
import {
  ArrowRight,
  ChartColumn,
  Edit,
  ListNumbered,
  QrCode,
  Renew,
  Security,
  Undo,
} from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import type { AttendancePhotoPolicy, ExamPaper } from "@/core/entities/contest.entity";
import { formatExamDuration } from "@/features/contest/domain/examPublishConfig";
import { getExamPublishIssueItems } from "@/features/contest/domain/examPublishIssues";
import { getExamPaper } from "@/infrastructure/api/repositories";
import { ConfirmDialog, ExamTypeIllustration, StatusIndicator } from "@/shared/ui/kit";
import { CHECK_STATUS } from "@/features/contest/constants/statusTones";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { examStepPath } from "../../../domain/examLifecycle";
import type { AdminPanelProps } from "../../../modules/types";
import { ExamWorkspaceSlots } from "../ExamWorkspaceSlots";
import {
  buildCodingBreakdown,
  buildPaperBreakdown,
  buildPrepareReadiness,
  formatTicketEndpoint,
} from "./prepare/prepareModel";
import {
  PrepareDrawer,
  type PrepareDrawerMode,
  type PrepareModalOptionField,
} from "./prepare/PrepareDrawer";
import { usePrepareSettings, type PublishDraft } from "./prepare/usePrepareSettings";
import styles from "./prepare/PrepareDashboard.module.scss";

const DIFFICULTY_FALLBACK: Record<string, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  unset: "未分級",
};

export default function PublishStep({ contest }: AdminPanelProps) {
  const { t, i18n } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const questionKindLabel = useQuestionTypeLabel();
  const navigate = useNavigate();
  const { classroomId = "" } = useParams();
  const requestStep = useContext(ExamWorkspaceSlots)?.requestStep;
  const settings = usePrepareSettings(contest);
  const { draft, startInput, endInput, error, busy, erroredFields } = settings;

  const [paperState, setPaperState] = useState<{
    contestId: string;
    paper: ExamPaper;
  } | null>(null);
  const [drawer, setDrawer] = useState<PrepareDrawerMode>(null);

  const contestId = contest?.id ?? "";
  const isPaper = contest?.contestType === "paper_exam";

  useEffect(() => {
    let active = true;
    if (!contestId || !isPaper) return;
    getExamPaper(contestId)
      .then((next) => {
        if (active && next) {
          setPaperState({ contestId, paper: next });
        }
      })
      .catch(() => {
        /* Fallback cleanly to examQuestionsCount when paper details fail or are unmocked. */
      });
    return () => {
      active = false;
    };
  }, [contestId, isPaper, contest?.examQuestionsCount]);

  if (!contest || !draft) return null;
  const exam = contest;
  const isDraft = exam.status === "draft";
  const toggleLabel = t(isDraft ? "examWorkspace.steps.publish" : "examWorkspace.publish.retract");

  const loadedPaper = isPaper && paperState?.contestId === exam.id ? paperState.paper : null;
  const questionCount = loadedPaper
    ? loadedPaper.questions.length
    : isPaper
      ? (exam.examQuestionsCount ?? 0)
      : (exam.problems?.length ?? 0);

  const paperIssues = loadedPaper ? getExamPublishIssueItems(loadedPaper.questions) : null;
  const breakdown = loadedPaper
    ? buildPaperBreakdown(loadedPaper.questions)
    : !isPaper
      ? buildCodingBreakdown(exam.problems ?? [])
      : { parts: [], count: questionCount, totalScore: 0 };

  const handleDeleteExam = async () => {
    setDrawer(null);
    await settings.deleteExam();
  };

  const goCompose = (issueQuestionId?: string) => {
    if (issueQuestionId && classroomId) {
      const base = examStepPath(classroomId, exam.id, "compose");
      navigate(`${base}?edit_item=${encodeURIComponent(issueQuestionId)}`);
      return;
    }
    if (requestStep) {
      requestStep("compose");
      return;
    }
    if (classroomId) {
      navigate(examStepPath(classroomId, exam.id, "compose"));
    }
  };

  const readiness = buildPrepareReadiness({
    contestType: exam.contestType,
    startTime: draft.startTime,
    endTime: draft.endTime,
    status: exam.status,
    questionCount,
    issues: paperIssues,
  });
  const startTicket = formatTicketEndpoint(draft.startTime, i18n.language);
  const endTicket = formatTicketEndpoint(draft.endTime, i18n.language);
  const crossDay = Boolean(startTicket && endTicket && startTicket.date !== endTicket.date);
  const scheduleTone =
    readiness.durationMinutes !== null && readiness.durationMinutes <= 0
      ? "danger"
      : readiness.endsInPast
        ? "warning"
        : "neutral";

  let saveStatusNode = null;
  if (settings.saveStatus === "saving") {
    saveStatusNode = (
      <span className={styles.saveStatus}>{t("examWorkspace.publish.saving", "儲存中…")}</span>
    );
  } else if (settings.saveStatus === "saved") {
    saveStatusNode = (
      <span className={styles.saveStatus}>{t("examWorkspace.publish.saved", "已儲存")}</span>
    );
  }

  const updateField = settings.updateField;
  const toggleStatus = settings.toggleStatus;

  const handleModalFieldUpdate = (
    field: PrepareModalOptionField,
    value: boolean | AttendancePhotoPolicy,
  ) => {
    updateField(field, value as PublishDraft[typeof field], true);
  };

  const handleCloseModal = () => {
    void settings.flush().catch(() => {});
    setDrawer(null);
  };

  const issueCount = paperIssues?.length ?? 0;

  return (
    <div className={styles.page}>
      {error && (
        <p role="alert" className={styles.alertBanner}>
          {error}
        </p>
      )}
      {erroredFields.length > 0 && (
        <div role="alert" className={styles.alertBanner}>
          <span>{t("examWorkspace.saveFailed", "儲存失敗")}</span>
          <button
            type="button"
            className={`${styles.inlineAction} ${styles.saveRetry}`}
            onClick={settings.retryErrored}
          >
            {t("examWorkspace.editConfirm.retry", "重試")}
          </button>
        </div>
      )}

      {/* The paper across the top: how many questions, how they split, and the publish switch. */}
      <div className={styles.paperBand}>
        <section
          aria-label={isPaper ? t("examWorkspace.prepare.paperTitle", "試卷") : t("examWorkspace.prepare.problemsTitle", "題目")}
          className={`${styles.cell} ${styles.composeCell}`}
          data-entry="prepare"
        >
        <div className={styles.composeBody}>
          <div className={styles.composeTop}>
            <div className={styles.composeHeading}>
              <h2 className={styles.composeLabel}>{isPaper ? t("examWorkspace.prepare.paperTitle", "試卷") : t("examWorkspace.prepare.problemsTitle", "題目")}</h2>
              <div className={styles.composeMetricRow}>
                <p className={styles.bigFigure}>
                  {t("examWorkspace.overview.questionCount", "{{count}} 題", {
                    count: breakdown.count,
                  })}
                </p>
                {breakdown.totalScore > 0 && (
                  <span className={styles.composeSub}>
                    {t("examWorkspace.overview.fullMark", "滿分 {{score}}", {
                      score: formatScoreCompact(breakdown.totalScore),
                    })}
                  </span>
                )}
                <span className={styles.composeTypeTag}>
                  {t("examWorkspace.types." + exam.contestType)}
                </span>
              </div>
            </div>

            <ExamTypeIllustration
              type={exam.contestType}
              size="lg"
              tone="entry"
              className={styles.composeIllustration}
            />
          </div>

          {breakdown.parts.length > 0 && (
            <div className={styles.breakdownWrap}>
              <div className={styles.breakdownBar} aria-hidden="true">
                {breakdown.parts.map((part) => (
                  <i
                    key={part.key}
                    data-breakdown={part.key}
                    style={{ flexGrow: part.count }}
                  />
                ))}
              </div>
              <div className={styles.breakdownLegend}>
                {breakdown.parts.map((part) => {
                  const partLabel = isPaper
                    ? questionKindLabel(part.key as QuestionKind)
                    : t(
                        `examWorkspace.prepare.difficulty.${part.key}`,
                        DIFFICULTY_FALLBACK[part.key] ?? part.key,
                      );
                  return (
                    <span key={part.key}>
                      <i data-breakdown={part.key} aria-hidden="true" />
                      {partLabel} {part.count}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Editing has its own page in the sidebar; here are only the fixes the paper needs and the publish switch. */}
        <div className={styles.actionList}>
          {issueCount > 0 && (
            <button
              type="button"
              data-navigation=""
              className={styles.actionRow}
              onClick={() => goCompose(paperIssues?.[0]?.questionId)}
            >
              <span className={styles.actionMain}>
                <StatusIndicator {...CHECK_STATUS.warning}>
                  {t("examWorkspace.prepare.issuesCount", "{{count}} 項待修正", { count: issueCount })}
                </StatusIndicator>
              </span>
              <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
            </button>
          )}
          {isDraft ? (
            <button
              type="button"
              className={styles.actionRow}
              data-emphasis="primary"
              disabled={busy || !exam.permissions?.canToggleStatus}
              onClick={() => void toggleStatus()}
            >
              <span className={styles.actionMain}>
                <span className={styles.actionTitle}>
                  {t("examWorkspace.prepare.publishExam", "發布考試")}
                </span>
              </span>
              <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className={styles.actionRow}
              disabled={busy || !exam.permissions?.canToggleStatus}
              onClick={() => void toggleStatus()}
            >
              <span className={styles.actionRowStart}>
                <Undo size={16} className={styles.actionRowIcon} aria-hidden="true" />
                <span className={styles.actionMain}>
                  <span className={styles.actionTitle}>{toggleLabel}</span>
                </span>
              </span>
            </button>
          )}
        </div>
      </section>
      </div>

      <div className={styles.splitLayout}>
        {/* Settings in two columns: when and how the exam runs on the left, what students read on the right. */}
        <div className={styles.leftPane}>
          {/* L1 (Top): Ticket-style Schedule & Duration */}
          <section
            aria-label={t("examWorkspace.publish.scheduleTitle", "考試時段")}
            className={styles.configSection}
          >
            <button
              type="button"
              data-navigation=""
              className={`${styles.configTrigger} ${styles.ticketTrigger}`}
              onClick={() => setDrawer("schedule")}
            >
              <div className={styles.cellHead}>
                <h2 className={styles.label}>
                  {t("examWorkspace.publish.scheduleTitle", "考試時段")}
                </h2>
                <div className={styles.cellMetaGroup}>
                  {saveStatusNode}
                  <span className={styles.configEditCue} aria-hidden="true">
                    <Edit size={14} />
                  </span>
                </div>
              </div>

              <div className={styles.ticketBoard}>
                <div className={styles.ticketEndpoint}>
                  <span className={styles.ticketRole}>
                    {t("examWorkspace.overview.startsAt", "開始")}
                  </span>
                  <span className={styles.ticketTime}>{startTicket?.time ?? "—"}</span>
                  <span className={styles.ticketDate} data-cross-day={String(crossDay)}>
                    {startTicket
                      ? `${startTicket.date}${startTicket.weekday ? ` ${startTicket.weekday}` : ""}`
                      : "—"}
                  </span>
                </div>

                <div className={styles.ticketBridge} data-tone={scheduleTone}>
                  <span className={styles.ticketDuration}>
                    {readiness.durationMinutes !== null && readiness.durationMinutes > 0
                      ? formatExamDuration(readiness.durationMinutes, t)
                      : "—"}
                  </span>
                  <div className={styles.ticketTrack} aria-hidden="true">
                    <span className={styles.ticketDot} />
                    <span className={styles.ticketLine} />
                    <ArrowRight size={12} className={styles.ticketArrow} />
                  </div>
                </div>

                <div className={`${styles.ticketEndpoint} ${styles.ticketEndpointEnd}`}>
                  <span className={styles.ticketRole}>
                    {t("examWorkspace.overview.endsAt", "結束")}
                  </span>
                  <span className={styles.ticketTime}>{endTicket?.time ?? "—"}</span>
                  <span className={styles.ticketDate} data-cross-day={String(crossDay)}>
                    {endTicket
                      ? `${endTicket.date}${endTicket.weekday ? ` ${endTicket.weekday}` : ""}`
                      : "—"}
                  </span>
                </div>
              </div>
            </button>
          </section>

          {/* L2 (Middle): Compact Square Control Blocks (Security + Answering Options) */}
          <section
            aria-label={t("examWorkspace.prepare.securityTitle", "防作弊與簽到")}
            className={styles.controlGroup}
          >
            <div className={styles.controlGrid}>
              <button
                type="button"
                data-navigation=""
                className={styles.controlTile}
                data-active={String(draft.cheatDetectionEnabled)}
                onClick={() => setDrawer("security")}
              >
                <div className={styles.controlTileTop}>
                  <Security size={16} className={styles.controlTileIcon} aria-hidden="true" />
                  <span className={styles.controlTileState}>
                    <span className={styles.configDot} data-active={String(draft.cheatDetectionEnabled)} aria-hidden="true" />
                    <span>
                      {draft.cheatDetectionEnabled
                        ? t("examWorkspace.prepare.stateEnabled", "已啟用")
                        : t("examWorkspace.prepare.stateDisabled", "未啟用")}
                    </span>
                  </span>
                </div>
                <div className={styles.controlTileBody}>
                  <span className={styles.controlTileName}>
                    {t("examWorkspace.prepare.antiCheat", "防作弊監控")}
                  </span>
                  {draft.cheatDetectionEnabled && draft.webcamRequired && (
                    <span className={styles.controlTileNote}>
                      {t("examWorkspace.prepare.webcamShort", "需開 Webcam")}
                    </span>
                  )}
                </div>
              </button>

              <button
                type="button"
                data-navigation=""
                className={styles.controlTile}
                data-active={String(draft.attendanceCheckEnabled)}
                onClick={() => setDrawer("security")}
              >
                <div className={styles.controlTileTop}>
                  <QrCode size={16} className={styles.controlTileIcon} aria-hidden="true" />
                  <span className={styles.controlTileState}>
                    <span className={styles.configDot} data-active={String(draft.attendanceCheckEnabled)} aria-hidden="true" />
                    <span>
                      {draft.attendanceCheckEnabled
                        ? t("examWorkspace.prepare.stateEnabled", "已啟用")
                        : t("examWorkspace.prepare.stateDisabled", "未啟用")}
                    </span>
                  </span>
                </div>
                <div className={styles.controlTileBody}>
                  <span className={styles.controlTileName}>
                    {t("settings.attendanceCheck.label", "QR 簽到簽退")}
                  </span>
                  {draft.attendanceCheckEnabled && (
                    <span className={styles.controlTileNote}>
                      {draft.attendancePhotoPolicy === "room_and_selfie"
                        ? t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭")
                        : t("settings.attendancePhotoPolicy.room", "後鏡頭現場")}
                    </span>
                  )}
                </div>
              </button>
            </div>
          </section>

          <section
            aria-label={t("examWorkspace.prepare.answeringOptionsTitle", "作答選項")}
            className={styles.controlGroup}
          >
            <div className={styles.controlGrid}>
              <button
                type="button"
                data-navigation=""
                className={styles.controlTile}
                data-active={String(draft.allowMultipleJoins)}
                onClick={() => setDrawer("options")}
              >
                <div className={styles.controlTileTop}>
                  <Renew size={16} className={styles.controlTileIcon} aria-hidden="true" />
                  <span className={styles.controlTileState}>
                    <span className={styles.configDot} data-active={String(draft.allowMultipleJoins)} aria-hidden="true" />
                    <span>
                      {draft.allowMultipleJoins
                        ? t("examWorkspace.prepare.stateEnabled", "已啟用")
                        : t("examWorkspace.prepare.stateDisabled", "未啟用")}
                    </span>
                  </span>
                </div>
                <div className={styles.controlTileBody}>
                  <span className={styles.controlTileName}>
                    {t("settings.allowMultipleJoins", "允許斷線重入")}
                  </span>
                </div>
              </button>

              <button
                type="button"
                data-navigation=""
                className={styles.controlTile}
                data-active={String(draft.scoreboardVisibleDuringContest)}
                onClick={() => setDrawer("options")}
              >
                <div className={styles.controlTileTop}>
                  <ChartColumn size={16} className={styles.controlTileIcon} aria-hidden="true" />
                  <span className={styles.controlTileState}>
                    <span className={styles.configDot} data-active={String(draft.scoreboardVisibleDuringContest)} aria-hidden="true" />
                    <span>
                      {draft.scoreboardVisibleDuringContest
                        ? t("examWorkspace.prepare.stateVisible", "顯示")
                        : t("examWorkspace.prepare.stateHidden", "隱藏")}
                    </span>
                  </span>
                </div>
                <div className={styles.controlTileBody}>
                  <span className={styles.controlTileName}>
                    {t("examWorkspace.publish.scoreboard", "考中顯示排行榜")}
                  </span>
                </div>
              </button>

              {isPaper && (
                <button
                  type="button"
                  data-navigation=""
                  className={`${styles.controlTile} ${styles.controlTileWide}`}
                  data-active="neutral"
                  onClick={() => setDrawer("options")}
                >
                  <span className={styles.controlWideLabel}>
                    <ListNumbered size={16} className={styles.controlTileIcon} aria-hidden="true" />
                    <span className={styles.controlTileName}>
                      {t("settings.questionNumbering", "題號顯示方式")}
                    </span>
                  </span>
                  <span className={styles.configRowValue}>
                    <span>{draft.expandQuestionNumbers ? "1. 2. 3." : "1(a). 1(b)."}</span>
                  </span>
                </button>
              )}
            </div>
          </section>
        </div>

        <div className={styles.rightPane}>
          {/* L3 (Bottom): Basic Info & Rules (vertically stacked, optional details) */}
          <section
            aria-label={t("examWorkspace.prepare.infoAndRules", "基本資訊")}
            className={`${styles.configSection} ${styles.infoSection}`}
          >
            <button
              type="button"
              data-navigation=""
              className={styles.configTrigger}
              onClick={() => setDrawer("info")}
            >
              <div className={styles.cellHead}>
                <h2 className={styles.label}>
                  {t("examWorkspace.prepare.infoAndRules", "基本資訊")}
                </h2>
                <span className={styles.configEditCue} aria-hidden="true">
                  <Edit size={14} />
                </span>
              </div>

              <div className={styles.infoBody}>
                <dl className={styles.infoSnippets}>
                  <div>
                    <dt>{t("examWorkspace.publish.description", "考試說明")}</dt>
                    <dd className={styles.infoSnippetText}>
                      {draft.description.trim() || (
                        <span className={styles.mutedText}>—</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("examWorkspace.publish.rules", "考試規則")}</dt>
                    <dd className={styles.infoSnippetRules}>
                      {draft.rules.trim() || (
                        <span className={styles.mutedText}>—</span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
            </button>
          </section>
        </div>
      </div>

      <PrepareDrawer
        mode={drawer}
        onClose={handleCloseModal}
        isPaper={isPaper}
        canDeleteExam={Boolean(exam.permissions?.canDeleteContest)}
        name={draft.name}
        description={draft.description}
        rules={draft.rules}
        startInput={startInput}
        endInput={endInput}
        durationMinutes={readiness.durationMinutes}
        endsInPast={readiness.endsInPast}
        cheatDetectionEnabled={draft.cheatDetectionEnabled}
        webcamRequired={draft.webcamRequired}
        attendanceCheckEnabled={draft.attendanceCheckEnabled}
        attendancePhotoPolicy={draft.attendancePhotoPolicy}
        allowMultipleJoins={draft.allowMultipleJoins}
        scoreboardVisibleDuringContest={draft.scoreboardVisibleDuringContest}
        expandQuestionNumbers={draft.expandQuestionNumbers}
        saveStatusNode={saveStatusNode}
        onScheduleChange={settings.changeSchedule}
        onApplyQuickDuration={settings.applyQuickDuration}
        onUpdateText={(field, value) => updateField(field, value)}
        onToggleCheatDetection={settings.toggleCheatDetection}
        onUpdateField={handleModalFieldUpdate}
        onDeleteExam={() => void handleDeleteExam()}
      />

      <ConfirmDialog
        {...settings.confirmModalProps}
        confirmLabel={settings.confirmModalProps.confirmLabel ?? tc("button.confirm")}
        cancelLabel={settings.confirmModalProps.cancelLabel ?? tc("button.cancel")}
      />
    </div>
  );
}
