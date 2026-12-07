import { useQuestionTypeLabel, type QuestionKind } from "@/shared/ui/questionType";
import { useCallback, useContext, useEffect, useState } from "react";
import {
  ArrowRight,
  ChartColumn,
  Edit,
  ListNumbered,
  Locked,
  QrCode,
  Renew,
  Security,
  Undo,
} from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import type {
  AttendancePhotoPolicy,
  ContestDetail,
  ExamPaper,
} from "@/core/entities/contest.entity";
import { useExamAutoSave } from "@/features/contest/components/admin/examEditor/hooks/useExamAutoSave";
import { getContestSettingsBackPath } from "@/features/contest/domain/contestAdminPaths";
import {
  addDurationToStart,
  formatExamDuration,
  fromLocalDateTimeInput,
  toLocalDateTimeInput,
} from "@/features/contest/domain/examPublishConfig";
import { getExamPublishIssueItems } from "@/features/contest/domain/examPublishIssues";
import { formatPaperQuestionLabel } from "@/features/contest/domain/paperQuestionLabels";
import { deleteContest, getExamPaper, updateContest } from "@/infrastructure/api/repositories";
import { ConfirmDialog, StatusIndicator } from "@/shared/ui/kit";
import { CHECK_STATUS } from "@/features/contest/constants/statusTones";
import { useConfirmModal } from "@/shared/ui/modal";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { examWindow } from "./overview/overviewModel";
import { useContest, useContestAdmin } from "../../../contexts";
import { examStepPath } from "../../../domain/examLifecycle";
import { useExamPublishWarning } from "../../../hooks/useExamPublishWarning";
import type { AdminPanelProps } from "../../../modules/types";
import { buildAdminPreparationOverview } from "../../admin/panels/adminOverviewDashboard.model";
import { ExamWorkspaceSlots, useExamBeforeLeave } from "../ExamWorkspaceSlots";
import {
  buildCodingBreakdown,
  buildCodingProblemOverview,
  buildPaperBreakdown,
  buildPaperQuestionOverview,
  buildPrepareReadiness,
} from "./prepare/prepareModel";
import {
  PrepareDrawer,
  type PrepareDrawerMode,
  type PrepareModalOptionField,
} from "./prepare/PrepareDrawer";
import styles from "./prepare/PrepareDashboard.module.scss";

interface PublishDraft {
  name: string;
  description: string;
  rules: string;
  startTime: string;
  endTime: string;
  attendanceCheckEnabled: boolean;
  attendancePhotoPolicy: AttendancePhotoPolicy;
  cheatDetectionEnabled: boolean;
  webcamRequired: boolean;
  allowMultipleJoins: boolean;
  scoreboardVisibleDuringContest: boolean;
  expandQuestionNumbers: boolean;
}

function toDraft(contest: ContestDetail): PublishDraft {
  return {
    name: contest.name || "",
    description: contest.description || "",
    rules: contest.rules || "",
    startTime: contest.startTime || "",
    endTime: contest.endTime || "",
    attendanceCheckEnabled: contest.attendanceCheckEnabled ?? false,
    attendancePhotoPolicy: contest.attendancePhotoPolicy ?? "room",
    cheatDetectionEnabled: contest.cheatDetectionEnabled ?? false,
    webcamRequired: contest.webcamRequired ?? false,
    allowMultipleJoins: contest.allowMultipleJoins ?? false,
    scoreboardVisibleDuringContest: contest.scoreboardVisibleDuringContest ?? false,
    expandQuestionNumbers: contest.expandQuestionNumbers ?? false,
  };
}

const MAX_OVERVIEW_ROWS = 8;

const DIFFICULTY_FALLBACK: Record<string, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  unset: "未分級",
};

export default function PublishStep({ contest }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const questionKindLabel = useQuestionTypeLabel();
  const navigate = useNavigate();
  const { classroomId = "" } = useParams();
  const requestStep = useContext(ExamWorkspaceSlots)?.requestStep;
  const { refreshContest } = useContest();
  const { participants } = useContestAdmin();
  const { confirm, modalProps } = useConfirmModal();
  const loadWarning = useExamPublishWarning(contest?.id, contest?.contestType);

  const [draftState, setDraftState] = useState<{ contestId: string; draft: PublishDraft } | null>(
    () => (contest ? { contestId: contest.id, draft: toDraft(contest) } : null),
  );
  if (contest && (!draftState || draftState.contestId !== contest.id)) {
    setDraftState({ contestId: contest.id, draft: toDraft(contest) });
  }
  const draft = draftState?.draft ?? (contest ? toDraft(contest) : null);

  const [paperState, setPaperState] = useState<{
    contestId: string;
    paper: ExamPaper;
  } | null>(null);
  const [drawer, setDrawer] = useState<PrepareDrawerMode>(null);
  const [batchSaved, setBatchSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [startInput, setStartInput] = useState(() =>
    contest ? toLocalDateTimeInput(contest.startTime) : "",
  );
  const [endInput, setEndInput] = useState(() =>
    contest ? toLocalDateTimeInput(contest.endTime) : "",
  );
  const [syncedInputId, setSyncedInputId] = useState(contest?.id ?? "");
  if (contest && contest.id !== syncedInputId) {
    setSyncedInputId(contest.id);
    setStartInput(toLocalDateTimeInput(contest.startTime));
    setEndInput(toLocalDateTimeInput(contest.endTime));
  }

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

  const autoSave = useExamAutoSave({
    contestId,
    debounceMs: 900,
    onSaveSuccess: (field) => {
      if (["name", "startTime", "endTime", "expandQuestionNumbers"].includes(field)) {
        void refreshContest();
      }
    },
  });

  const flushSettings = useCallback(async () => {
    if (!(await autoSave.flushPending())) {
      throw new Error(t("examWorkspace.saveFailed"));
    }
  }, [autoSave, t]);

  useExamBeforeLeave(flushSettings);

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
  const paperOverview = loadedPaper
    ? buildPaperQuestionOverview(loadedPaper.questions, paperIssues ?? [])
    : null;
  const codingOverview = !isPaper ? buildCodingProblemOverview(exam.problems ?? []) : null;
  const visiblePaperRows = paperOverview?.rows.slice(0, MAX_OVERVIEW_ROWS) ?? [];
  const visibleCodingRows = codingOverview?.rows.slice(0, MAX_OVERVIEW_ROWS) ?? [];

  const patchDraft = (patch: Partial<PublishDraft>) => {
    setDraftState((prev) =>
      prev
        ? { ...prev, draft: { ...prev.draft, ...patch } }
        : { contestId: exam.id, draft: { ...toDraft(exam), ...patch } },
    );
  };

  const updateField = <K extends keyof PublishDraft>(
    field: K,
    value: PublishDraft[K],
    immediate = false,
  ) => {
    setError("");
    setBatchSaved(false);
    patchDraft({ [field]: value } as Partial<PublishDraft>);
    if (immediate) {
      void autoSave.saveField(field, value);
    } else {
      autoSave.debouncedSaveField(field, value);
    }
  };

  const handleScheduleChange = (field: "startTime" | "endTime", rawValue: string) => {
    if (field === "startTime") setStartInput(rawValue);
    else setEndInput(rawValue);

    const iso = fromLocalDateTimeInput(rawValue);
    if (iso) {
      updateField(field, iso);
    }
  };

  const applyQuickDuration = async (minutes: number) => {
    const next = addDurationToStart(draft.startTime, minutes);
    setError("");
    setBatchSaved(false);
    patchDraft(next);
    setStartInput(toLocalDateTimeInput(next.startTime));
    setEndInput(toLocalDateTimeInput(next.endTime));
    try {
      await autoSave.flushPending();
      await updateContest(exam.id, next);
      setBatchSaved(true);
      await refreshContest();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : t("examWorkspace.saveFailed", "儲存失敗"),
      );
    }
  };

  const toggleStatus = async () => {
    if (busy || !exam.permissions?.canToggleStatus) return;
    setBusy(true);
    setError("");
    try {
      await flushSettings();
      if (isDraft) {
        const readiness = buildAdminPreparationOverview({
          contest: { ...exam, startTime: draft.startTime, endTime: draft.endTime },
          participants,
        });
        if (!readiness.canPublish) {
          setError(t("adminOverview.preparation.blockedBySchedule"));
          return;
        }
        if (
          !readiness.checklist.some((item) => item.key === "problems" && item.level === "done")
        ) {
          const proceed = await confirm({
            title: t("examWorkspace.publish.emptyTitle"),
            body: t("adminOverview.preparation.confirm.publishWithoutProblemsBody"),
            confirmLabel: t("adminOverview.preparation.confirm.publishAnyway"),
            cancelLabel: tc("button.cancel"),
          });
          if (!proceed) return;
        }
        const warning = await loadWarning();
        if (
          warning &&
          !(await confirm({
            title: t("settings.publishCheck.title"),
            body: warning,
            confirmLabel: t("adminOverview.preparation.confirm.publishAnyway"),
            cancelLabel: tc("button.cancel"),
          }))
        ) {
          return;
        }
      } else if (
        !(await confirm({
          title: t("examWorkspace.publish.retractTitle"),
          body: t("examWorkspace.publish.retractBody"),
          confirmLabel: toggleLabel,
          cancelLabel: tc("button.cancel"),
          danger: true,
        }))
      ) {
        return;
      }
      await updateContest(exam.id, { status: isDraft ? "published" : "draft" });
      await refreshContest();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t("adminOverview.actions.publishContestFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExam = async () => {
    setDrawer(null);
    const confirmed = await confirm({
      title: t("settings.confirmDelete"),
      confirmLabel: tc("button.delete"),
      cancelLabel: tc("button.cancel"),
      danger: true,
    });
    if (!confirmed) return;
    await deleteContest(exam.id);
    navigate(getContestSettingsBackPath(exam.id, exam.boundClassroomId));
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
  const windowFormatted =
    draft.startTime && draft.endTime ? examWindow(draft.startTime, draft.endTime) : null;

  const erroredFields = Object.entries(autoSave.fieldStates)
    .filter(([, state]) => state.status === "error")
    .map(([field]) => field);

  let saveStatusNode = null;
  if (autoSave.globalStatus === "saving") {
    saveStatusNode = (
      <span className={styles.saveStatus}>{t("examWorkspace.publish.saving", "儲存中…")}</span>
    );
  } else if (autoSave.globalStatus === "saved" || batchSaved) {
    saveStatusNode = (
      <span className={styles.saveStatus}>{t("examWorkspace.publish.saved", "已儲存")}</span>
    );
  }

  const handleToggleCheatDetection = (checked: boolean) => {
    if (!checked && draft.webcamRequired) {
      setError("");
      setBatchSaved(false);
      patchDraft({ cheatDetectionEnabled: false, webcamRequired: false });
      void autoSave.saveField("cheatDetectionEnabled", false);
      void autoSave.saveField("webcamRequired", false);
    } else {
      updateField("cheatDetectionEnabled", checked, true);
    }
  };

  const handleModalFieldUpdate = (
    field: PrepareModalOptionField,
    value: boolean | AttendancePhotoPolicy,
  ) => {
    updateField(field, value as PublishDraft[typeof field], true);
  };

  const handleCloseModal = () => {
    void autoSave.flushPending();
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
            onClick={() => erroredFields.forEach((f) => autoSave.retrySave(f))}
          >
            {t("examWorkspace.editConfirm.retry", "重試")}
          </button>
        </div>
      )}

      <div className={styles.splitLayout}>
        {/* Left Half: Read-only Exam Configuration (click any block to open modal) */}
        <div className={styles.leftPane}>
          {/* L1: Basic Info & Rules */}
          <section
            aria-label={t("examWorkspace.prepare.infoAndRules", "基本資訊")}
            className={styles.configSection}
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
                <div className={styles.cellMetaGroup}>
                  {saveStatusNode}
                  <span className={styles.configEditCue} aria-hidden="true">
                    <Edit size={14} />
                  </span>
                </div>
              </div>

              <div className={styles.infoBody}>
                <dl className={styles.infoSnippets}>
                  <div>
                    <dt>{t("examWorkspace.publish.description", "考試說明")}</dt>
                    <dd>
                      {draft.description.trim() || (
                        <span className={styles.mutedText}>—</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("examWorkspace.publish.rules", "考試規則")}</dt>
                    <dd>
                      {draft.rules.trim() || (
                        <span className={styles.mutedText}>—</span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
            </button>
          </section>

          {/* L2: Schedule & Duration */}
          <section
            aria-label={t("examWorkspace.publish.scheduleTitle", "考試時段")}
            className={styles.configSection}
          >
            <button
              type="button"
              data-navigation=""
              className={styles.configTrigger}
              onClick={() => setDrawer("schedule")}
            >
              <div className={styles.cellHead}>
                <h2 className={styles.label}>
                  {t("examWorkspace.publish.scheduleTitle", "考試時段")}
                </h2>
                <span className={styles.configEditCue} aria-hidden="true">
                  <Edit size={14} />
                </span>
              </div>

              <div className={styles.scheduleSummaryRow}>
                <p
                  className={styles.scheduleFigure}
                  data-tone={
                    readiness.durationMinutes !== null && readiness.durationMinutes <= 0
                      ? "danger"
                      : readiness.endsInPast
                        ? "warning"
                        : undefined
                  }
                >
                  {readiness.durationMinutes !== null && readiness.durationMinutes > 0
                    ? formatExamDuration(readiness.durationMinutes, t)
                    : "—"}
                </p>

                <dl className={styles.scheduleTimes}>
                  <div>
                    <dt>{t("examWorkspace.overview.startsAt", "開始")}</dt>
                    <dd>{windowFormatted?.start ?? "—"}</dd>
                  </div>
                  <div>
                    <dt>{t("examWorkspace.overview.endsAt", "結束")}</dt>
                    <dd>{windowFormatted?.end ?? "—"}</dd>
                  </div>
                </dl>
              </div>
            </button>
          </section>

          {/* L3: Security & Attendance */}
          <section
            aria-label={t("examWorkspace.prepare.securityTitle", "防作弊與簽到")}
            className={styles.configSection}
          >
            <button
              type="button"
              data-navigation=""
              className={styles.configTrigger}
              onClick={() => setDrawer("security")}
            >
              <div className={styles.cellHead}>
                <h2 className={styles.label}>
                  {t("examWorkspace.prepare.securityTitle", "防作弊與簽到")}
                </h2>
                <span className={styles.configEditCue} aria-hidden="true">
                  <Edit size={14} />
                </span>
              </div>

              <dl className={styles.configRows}>
                <div className={styles.configRow}>
                  <dt className={styles.configRowLabel}>
                    <Security size={15} className={styles.configRowIcon} aria-hidden="true" />
                    <span>{t("examWorkspace.prepare.antiCheat", "防作弊監控")}</span>
                  </dt>
                  <dd
                    className={styles.configRowValue}
                    data-active={String(draft.cheatDetectionEnabled)}
                  >
                    <span
                      className={styles.configDot}
                      data-active={String(draft.cheatDetectionEnabled)}
                      aria-hidden="true"
                    />
                    <span>
                      {draft.cheatDetectionEnabled
                        ? draft.webcamRequired
                          ? `${t("examWorkspace.prepare.stateEnabled", "已啟用")} · ${t("examWorkspace.prepare.webcamShort", "需開 Webcam")}`
                          : t("examWorkspace.prepare.stateEnabled", "已啟用")
                        : t("examWorkspace.prepare.stateDisabled", "未啟用")}
                    </span>
                  </dd>
                </div>

                <div className={styles.configRow}>
                  <dt className={styles.configRowLabel}>
                    <QrCode size={15} className={styles.configRowIcon} aria-hidden="true" />
                    <span>{t("settings.attendanceCheck.label", "QR 簽到簽退")}</span>
                  </dt>
                  <dd
                    className={styles.configRowValue}
                    data-active={String(draft.attendanceCheckEnabled)}
                  >
                    <span
                      className={styles.configDot}
                      data-active={String(draft.attendanceCheckEnabled)}
                      aria-hidden="true"
                    />
                    <span>
                      {draft.attendanceCheckEnabled
                        ? `${t("examWorkspace.prepare.stateEnabled", "已啟用")} · ${
                            draft.attendancePhotoPolicy === "room_and_selfie"
                              ? t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭")
                              : t("settings.attendancePhotoPolicy.room", "後鏡頭現場")
                          }`
                        : t("examWorkspace.prepare.stateDisabled", "未啟用")}
                    </span>
                  </dd>
                </div>
              </dl>
            </button>
          </section>

          {/* L4: Answering Options */}
          <section
            aria-label={t("examWorkspace.prepare.answeringOptionsTitle", "作答選項")}
            className={styles.configSection}
          >
            <button
              type="button"
              data-navigation=""
              className={styles.configTrigger}
              onClick={() => setDrawer("options")}
            >
              <div className={styles.cellHead}>
                <h2 className={styles.label}>
                  {t("examWorkspace.prepare.answeringOptionsTitle", "作答選項")}
                </h2>
                <span className={styles.configEditCue} aria-hidden="true">
                  <Edit size={14} />
                </span>
              </div>

              <dl className={styles.configRows}>
                <div className={styles.configRow}>
                  <dt className={styles.configRowLabel}>
                    <Renew size={15} className={styles.configRowIcon} aria-hidden="true" />
                    <span>{t("settings.allowMultipleJoins", "允許斷線重入")}</span>
                  </dt>
                  <dd
                    className={styles.configRowValue}
                    data-active={String(draft.allowMultipleJoins)}
                  >
                    <span
                      className={styles.configDot}
                      data-active={String(draft.allowMultipleJoins)}
                      aria-hidden="true"
                    />
                    <span>
                      {draft.allowMultipleJoins
                        ? t("examWorkspace.prepare.stateEnabled", "已啟用")
                        : t("examWorkspace.prepare.stateDisabled", "未啟用")}
                    </span>
                  </dd>
                </div>

                <div className={styles.configRow}>
                  <dt className={styles.configRowLabel}>
                    <ChartColumn size={15} className={styles.configRowIcon} aria-hidden="true" />
                    <span>{t("examWorkspace.publish.scoreboard", "考中顯示排行榜")}</span>
                  </dt>
                  <dd
                    className={styles.configRowValue}
                    data-active={String(draft.scoreboardVisibleDuringContest)}
                  >
                    <span
                      className={styles.configDot}
                      data-active={String(draft.scoreboardVisibleDuringContest)}
                      aria-hidden="true"
                    />
                    <span>
                      {draft.scoreboardVisibleDuringContest
                        ? t("examWorkspace.prepare.stateVisible", "顯示")
                        : t("examWorkspace.prepare.stateHidden", "隱藏")}
                    </span>
                  </dd>
                </div>

                {isPaper && (
                  <div className={styles.configRow}>
                    <dt className={styles.configRowLabel}>
                      <ListNumbered size={15} className={styles.configRowIcon} aria-hidden="true" />
                      <span>{t("settings.questionNumbering", "題號顯示方式")}</span>
                    </dt>
                    <dd className={styles.configRowValue}>
                      {exam.questionEditLocked && <Locked size={12} aria-hidden="true" />}
                      <span>{draft.expandQuestionNumbers ? "1. 2. 3." : "1(a). 1(b)."}</span>
                    </dd>
                  </div>
                )}
              </dl>
            </button>
          </section>
        </div>

        {/* Right Half: Questions / Paper Workbench & Overview */}
        <div className={styles.rightPane}>
          {/* R1: Questions Breakdown & Prepare Flush Footer Actions */}
          <section
            aria-label={t("examWorkspace.prepare.questionsTileTitle", "試卷與出題工作台")}
            className={`${styles.cell} ${styles.composeCell}`}
            data-entry="prepare"
          >
          <div className={styles.composeBody}>
            <div className={styles.composeTop}>
              <div className={styles.composeHeading}>
                <h2 className={styles.composeLabel}>
                  {t("examWorkspace.prepare.questionsTileTitle", "試卷與出題工作台")}
                </h2>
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

              <svg viewBox="0 0 64 48" className={styles.composeIllustration} aria-hidden="true">
                <rect x="8" y="4" width="34" height="40" className={styles.composePaperFill} />
                <line x1="15" y1="14" x2="35" y2="14" />
                <line x1="15" y1="22" x2="35" y2="22" />
                <line x1="15" y1="30" x2="27" y2="30" />
                <path d="M38 40 L54 16 L58 19 L42 43 Z" className={styles.composeAccentFill} />
              </svg>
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

          <div className={styles.actionList}>
            {isDraft ? (
              <>
                <button
                  type="button"
                  data-navigation=""
                  className={styles.actionRow}
                  onClick={() => goCompose(paperIssues?.[0]?.questionId)}
                >
                  <span className={styles.actionMain}>
                    <span className={styles.actionTitle}>
                      {isPaper
                        ? t("examWorkspace.prepare.editPaper", "前往考卷編輯")
                        : t("examWorkspace.prepare.editProblems", "前往題目編輯")}
                    </span>
                  </span>
                  <span className={styles.actionTrail}>
                    {issueCount > 0 && (
                      <StatusIndicator {...CHECK_STATUS.warning}>
                        {t("examWorkspace.prepare.issuesCount", "{{count}} 項待修正", {
                          count: issueCount,
                        })}
                      </StatusIndicator>
                    )}
                    <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
                  </span>
                </button>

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
              </>
            ) : (
              <>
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

                <button
                  type="button"
                  data-navigation=""
                  className={styles.actionRow}
                  onClick={() => goCompose(paperIssues?.[0]?.questionId)}
                >
                  <span className={styles.actionMain}>
                    <span className={styles.actionTitle}>
                      {isPaper
                        ? t("examWorkspace.prepare.editPaper", "前往考卷編輯")
                        : t("examWorkspace.prepare.editProblems", "前往題目編輯")}
                    </span>
                  </span>
                  <span className={styles.actionTrail}>
                    {issueCount > 0 && (
                      <StatusIndicator {...CHECK_STATUS.warning}>
                        {t("examWorkspace.prepare.issuesCount", "{{count}} 項待修正", {
                          count: issueCount,
                        })}
                      </StatusIndicator>
                    )}
                    <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
                  </span>
                </button>
              </>
            )}
          </div>
        </section>

          {/* R2: Question / Problem Overview */}
          <section
            aria-label={t("examWorkspace.prepare.questionOverviewTitle", "試題總覽")}
            className={`${styles.cell} ${styles.overviewCell}`}
          >
          {isPaper && paperOverview ? (
            <>
              <div className={styles.overviewHeader}>
                <div className={styles.cellHead}>
                  <h2 className={styles.label}>
                    {t("examWorkspace.prepare.questionOverviewTitle", "試題總覽")}
                  </h2>
                </div>
                <div className={styles.overviewStats}>
                  <span className={styles.overviewStat}>
                    {t("examWorkspace.prepare.autoGraded", "自動批改")}
                    <span className={styles.overviewStatValue}>
                      {paperOverview.autoGradedCount}
                    </span>
                  </span>
                  <span className={styles.overviewStat}>
                    {t("examWorkspace.prepare.manualGraded", "人工批改")}
                    <span className={styles.overviewStatValue}>
                      {paperOverview.manualGradedCount}
                    </span>
                  </span>
                  <span className={styles.overviewStat}>
                    {t("examWorkspace.prepare.averageScore", "平均配分")}
                    <span className={styles.overviewStatValue}>
                      {t("examWorkspace.prepare.scorePoints", "{{score}} 分", {
                        score: formatScoreCompact(paperOverview.averageScore),
                      })}
                    </span>
                  </span>
                  {paperOverview.groupCount > 0 && (
                    <span className={styles.overviewStat}>
                      {t("examWorkspace.prepare.questionGroups", "題組")}
                      <span className={styles.overviewStatValue}>
                        {t("examWorkspace.prepare.groupsCount", "{{count}} 組", {
                          count: paperOverview.groupCount,
                        })}
                      </span>
                    </span>
                  )}
                  <span className={styles.overviewStat}>
                    {t("examWorkspace.prepare.paperCheck", "試題檢查")}
                    <span className={styles.overviewStatValue}>
                      <StatusIndicator {...CHECK_STATUS[paperOverview.issueCount > 0 ? "warning" : "done"]}>
                        {paperOverview.issueCount > 0
                          ? t("examWorkspace.prepare.issuesCount", "{{count}} 項待修正", {
                              count: paperOverview.issueCount,
                            })
                          : t("examWorkspace.prepare.checkPassed", "通過")}
                      </StatusIndicator>
                    </span>
                  </span>
                </div>
              </div>

              {visiblePaperRows.length > 0 ? (
                <div className={styles.questionCardGrid}>
                  {visiblePaperRows.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      data-navigation=""
                      className={styles.questionCard}
                      onClick={() => goCompose(row.id)}
                    >
                      <div className={styles.cardHead}>
                        <span className={styles.cardHeadLeft}>
                          <span className={styles.cardIndex}>
                            {formatPaperQuestionLabel(row.label)}
                          </span>
                          <span className={styles.cardType}>
                            {questionKindLabel(row.questionType)}
                          </span>
                        </span>
                        <span className={styles.cardScore}>
                          {t("examWorkspace.prepare.scorePoints", "{{score}} 分", {
                            score: formatScoreCompact(row.score),
                          })}
                        </span>
                      </div>

                      <p
                        className={styles.cardPrompt}
                        data-empty={row.promptPreview ? undefined : "true"}
                      >
                        {row.promptPreview ||
                          t("examWorkspace.prepare.emptyPrompt", "尚未填寫題幹內容")}
                      </p>

                      {row.issueKind && (
                        <div className={styles.cardFoot}>
                          <StatusIndicator {...CHECK_STATUS.warning}>
                            {row.issueKind === "missingAnswer"
                              ? t("examWorkspace.prepare.issueMissingAnswer", "缺參考答案")
                              : t("examWorkspace.prepare.issueDefaultContent", "預設題幹待修改")}
                          </StatusIndicator>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              ) : (
                <p className={styles.overviewEmpty}>
                  {t("examWorkspace.prepare.noQuestions", "尚未新增題目")}
                </p>
              )}

              {paperOverview.rows.length > MAX_OVERVIEW_ROWS && (
                <div className={styles.questionOverviewFoot}>
                  <button
                    type="button"
                    data-navigation=""
                    className={styles.questionMoreBtn}
                    onClick={() => goCompose()}
                  >
                    <span>
                      {t("examWorkspace.prepare.viewAllQuestions", "查看全部 {{count}} 題", {
                        count: paperOverview.rows.length,
                      })}
                    </span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
            </>
          ) : codingOverview ? (
            <>
              <div className={styles.overviewHeader}>
                <div className={styles.cellHead}>
                  <h2 className={styles.label}>
                    {t("examWorkspace.prepare.questionOverviewTitle", "試題總覽")}
                  </h2>
                </div>
                <div className={styles.overviewStats}>
                  <span className={styles.overviewStat}>
                    {t("examWorkspace.prepare.averageScore", "平均配分")}
                    <span className={styles.overviewStatValue}>
                      {t("examWorkspace.prepare.scorePoints", "{{score}} 分", {
                        score: formatScoreCompact(codingOverview.averageScore),
                      })}
                    </span>
                  </span>
                  <span className={styles.overviewStat}>
                    {t("examWorkspace.prepare.fromBank", "題庫匯入")}
                    <span className={styles.overviewStatValue}>
                      {codingOverview.bankImportedCount}
                    </span>
                  </span>
                </div>
              </div>

              {visibleCodingRows.length > 0 ? (
                <div className={styles.questionCardGrid}>
                  {visibleCodingRows.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      data-navigation=""
                      className={styles.questionCard}
                      onClick={() => goCompose()}
                    >
                      <div className={styles.cardHead}>
                        <span className={styles.cardHeadLeft}>
                          <span className={styles.cardIndex}>{row.label}.</span>
                          <span className={styles.cardType}>
                            {t(
                              `examWorkspace.prepare.difficulty.${row.difficulty?.toLowerCase() ?? "unset"}`,
                              DIFFICULTY_FALLBACK[row.difficulty?.toLowerCase() ?? "unset"] ?? "未分級",
                            )}
                          </span>
                        </span>
                        <span className={styles.cardScore}>
                          {t("examWorkspace.prepare.scorePoints", "{{score}} 分", {
                            score: formatScoreCompact(row.maxScore),
                          })}
                        </span>
                      </div>

                      <p className={styles.cardPrompt}>{row.title}</p>

                      {row.fromBank && (
                        <div className={styles.cardFoot}>
                          <span className={styles.cardSource}>
                            {t("examWorkspace.prepare.fromBank", "題庫匯入")}
                          </span>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              ) : (
                <p className={styles.overviewEmpty}>
                  {t("examWorkspace.prepare.noProblems", "尚未新增題目")}
                </p>
              )}

              {codingOverview.rows.length > MAX_OVERVIEW_ROWS && (
                <div className={styles.questionOverviewFoot}>
                  <button
                    type="button"
                    data-navigation=""
                    className={styles.questionMoreBtn}
                    onClick={() => goCompose()}
                  >
                    <span>
                      {t("examWorkspace.prepare.viewAllQuestions", "查看全部 {{count}} 題", {
                        count: codingOverview.rows.length,
                      })}
                    </span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className={styles.overviewHeader}>
              <div className={styles.cellHead}>
                <h2 className={styles.label}>
                  {t("examWorkspace.prepare.questionOverviewTitle", "試題總覽")}
                </h2>
              </div>
              {questionCount === 0 && (
                <p className={styles.mutedText}>
                  {t("examWorkspace.prepare.noQuestions", "尚未新增題目")}
                </p>
              )}
            </div>
          )}
        </section>
        </div>
      </div>

      <PrepareDrawer
        mode={drawer}
        onClose={handleCloseModal}
        isPaper={isPaper}
        questionEditLocked={Boolean(exam.questionEditLocked)}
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
        onScheduleChange={handleScheduleChange}
        onApplyQuickDuration={applyQuickDuration}
        onUpdateText={(field, value) => updateField(field, value)}
        onToggleCheatDetection={handleToggleCheatDetection}
        onUpdateField={handleModalFieldUpdate}
        onDeleteExam={() => void handleDeleteExam()}
      />

      <ConfirmDialog
        {...modalProps}
        confirmLabel={modalProps.confirmLabel ?? tc("button.confirm")}
        cancelLabel={modalProps.cancelLabel ?? tc("button.cancel")}
      />
    </div>
  );
}
