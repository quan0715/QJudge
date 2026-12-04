import { useCallback, useContext, useEffect, useId, useState } from "react";
import {
  ChartColumn,
  Edit,
  Education,
  ListNumbered,
  Locked,
  Notebook,
  QrCode,
  Renew,
  Security,
  Video,
} from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { AttendancePhotoPolicy, ContestDetail } from "@/core/entities/contest.entity";
import { useExamAutoSave } from "@/features/contest/components/admin/examEditor/hooks/useExamAutoSave";
import { getContestSettingsBackPath } from "@/features/contest/domain/contestAdminPaths";
import {
  EXAM_PRESETS,
  addDurationToStart,
  computeExamDurationMinutes,
  detectExamPreset,
  formatExamDuration,
  fromLocalDateTimeInput,
  toLocalDateTimeInput,
  type ExamPresetId,
} from "@/features/contest/domain/examPublishConfig";
import { deleteContest, updateContest } from "@/infrastructure/api/repositories";
import { Button, ConfirmDialog, Switch } from "@/shared/ui/kit";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { useConfirmModal } from "@/shared/ui/modal";
import { useContest, useContestAdmin } from "../../../contexts";
import { useExamPublishWarning } from "../../../hooks/useExamPublishWarning";
import type { AdminPanelProps } from "../../../modules/types";
import { buildAdminPreparationOverview } from "../../admin/panels/adminOverviewDashboard.model";
import {
  ExamHeaderActions,
  ExamWorkspaceSlots,
  useExamBeforeLeave,
} from "../ExamWorkspaceSlots";
import { PublishJourneyPreview } from "./PublishJourneyPreview";
import styles from "./PublishStep.module.scss";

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

const PRESET_ICONS: Record<ExamPresetId, typeof Notebook> = {
  practice: Notebook,
  in_class: Education,
  proctored: Security,
};

const QUICK_DURATIONS = [50, 90, 120] as const;

export default function PublishStep({ contest, onPreview }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const navigate = useNavigate();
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

  const [editingField, setEditingField] = useState<"name" | "description" | null>(null);
  const [rulesPreview, setRulesPreview] = useState(false);
  const [presetBusy, setPresetBusy] = useState(false);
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

  const startId = useId();
  const endId = useId();
  const attendanceLabelId = useId();
  const proctorLabelId = useId();
  const webcamLabelId = useId();
  const rejoinLabelId = useId();
  const scoreboardLabelId = useId();

  const contestId = contest?.id ?? "";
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

  useEffect(() => {
    if (editingField === "name") {
      document.getElementById("publish-exam-name")?.focus();
    } else if (editingField === "description") {
      document.getElementById("publish-exam-description")?.focus();
    }
  }, [editingField]);

  if (!contest || !draft) return null;
  const exam = contest;
  const isDraft = exam.status === "draft";
  const toggleLabel = t(isDraft ? "examWorkspace.steps.publish" : "examWorkspace.publish.retract");

  const questionCount =
    exam.contestType === "paper_exam" ? exam.examQuestionsCount : (exam.problems?.length ?? 0);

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

  const applyPreset = async (presetId: ExamPresetId) => {
    if (presetBusy || busy) return;
    const presetValues = EXAM_PRESETS[presetId];
    const previous = draft;
    setError("");
    setBatchSaved(false);
    setPresetBusy(true);
    patchDraft(presetValues);
    try {
      await autoSave.flushPending();
      await updateContest(exam.id, presetValues);
      setBatchSaved(true);
      await refreshContest();
    } catch (failure) {
      patchDraft(previous);
      setError(
        failure instanceof Error ? failure.message : t("examWorkspace.saveFailed", "儲存失敗"),
      );
    } finally {
      setPresetBusy(false);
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

  const toggleConfig = {
    attendanceCheckEnabled: draft.attendanceCheckEnabled,
    attendancePhotoPolicy: draft.attendancePhotoPolicy,
    cheatDetectionEnabled: draft.cheatDetectionEnabled,
    webcamRequired: draft.webcamRequired,
    allowMultipleJoins: draft.allowMultipleJoins,
    scoreboardVisibleDuringContest: draft.scoreboardVisibleDuringContest,
  };
  const presetMatch = detectExamPreset(toggleConfig);
  const durationMinutes = computeExamDurationMinutes(draft.startTime, draft.endTime);
  const endMs = Date.parse(draft.endTime);
  const endsInPast = isDraft && Number.isFinite(endMs) && endMs < Date.now();
  const canPublish = durationMinutes !== null && durationMinutes > 0;

  const erroredFields = Object.entries(autoSave.fieldStates)
    .filter(([, state]) => state.status === "error")
    .map(([field]) => field);

  let saveStatusNode = null;
  if (erroredFields.length > 0) {
    saveStatusNode = (
      <span className={styles.saveStatus}>
        {t("examWorkspace.saveFailed", "儲存失敗")}
        <button
          type="button"
          className={styles.saveRetry}
          onClick={() => erroredFields.forEach((f) => autoSave.retrySave(f))}
        >
          {t("examWorkspace.editConfirm.retry", "重試")}
        </button>
      </span>
    );
  } else if (autoSave.globalStatus === "saving" || presetBusy) {
    saveStatusNode = (
      <span className={styles.saveStatus}>{t("examWorkspace.publish.saving", "儲存中…")}</span>
    );
  } else if (autoSave.globalStatus === "saved" || batchSaved) {
    saveStatusNode = (
      <span className={styles.saveStatus}>{t("examWorkspace.publish.saved", "已儲存")}</span>
    );
  }

  return (
    <div className={styles.page}>
      <ExamHeaderActions>
        {onPreview && (
          <Button onClick={onPreview}>{t("examWorkspace.publish.preview")}</Button>
        )}
        <Button
          kind={isDraft ? "primary" : "secondary"}
          disabled={busy || !exam.permissions?.canToggleStatus}
          onClick={() => void toggleStatus()}
        >
          {toggleLabel}
        </Button>
      </ExamHeaderActions>

      {error && (
        <p role="alert" className={styles.alert}>
          {error}
        </p>
      )}

      <div className={styles.grid}>
        <div className={styles.main}>
          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitleWrap}>
                <h2 className={styles.sectionTitle}>
                  {t("examWorkspace.publish.presetsTitle", "選擇考場情境")}
                </h2>
                <p className={styles.sectionHint}>
                  {t(
                    "examWorkspace.publish.presetsHint",
                    "套用常見教學組合後，仍可在下方個別微調。",
                  )}
                </p>
              </div>
              {saveStatusNode}
            </div>
            <div className={styles.presets}>
              {(["practice", "in_class", "proctored"] as const).map((id) => {
                const Icon = PRESET_ICONS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={presetBusy}
                    aria-pressed={presetMatch === id}
                    className={styles.presetCard}
                    onClick={() => void applyPreset(id)}
                  >
                    <span className={styles.presetHead}>
                      <Icon size={16} aria-hidden="true" />
                      <span>{t(`examWorkspace.publish.presets.${id}.title`)}</span>
                    </span>
                    <span className={styles.presetDesc}>
                      {t(`examWorkspace.publish.presets.${id}.desc`)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className={styles.section}>
            <div className={styles.sectionTitleWrap}>
              <h2 className={styles.sectionTitle}>
                {t("settings.basicInfo", "基本資訊")}
              </h2>
            </div>
            <div className={styles.cardList}>
              <div className={styles.specRow}>
                <span className={styles.specLabel}>{t("examWorkspace.publish.name", "考試名稱")}</span>
                {editingField === "name" ? (
                  <input
                    id="publish-exam-name"
                    type="text"
                    className={styles.textInput}
                    aria-label={t("examWorkspace.publish.name", "考試名稱")}
                    value={draft.name}
                    onChange={(event) => updateField("name", event.target.value)}
                    onBlur={() => setEditingField(null)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === "Escape") {
                        setEditingField(null);
                      }
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className={styles.clickValue}
                    aria-label={t("examWorkspace.publish.name", "考試名稱")}
                    onClick={() => setEditingField("name")}
                  >
                    <span className={styles.titleValue}>
                      {draft.name.trim() || (
                        <span className={styles.placeholder}>
                          {t("examWorkspace.publish.untitled", "未命名考試")}
                        </span>
                      )}
                    </span>
                    <Edit size={14} className={styles.editCue} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className={styles.specRow}>
                <span className={styles.specLabel}>
                  {t("examWorkspace.publish.description", "考試說明")}
                </span>
                {editingField === "description" ? (
                  <textarea
                    id="publish-exam-description"
                    className={styles.textArea}
                    aria-label={t("examWorkspace.publish.description", "考試說明")}
                    placeholder={t(
                      "examWorkspace.publish.descriptionPlaceholder",
                      "簡短說明考試範圍或注意事項，學生點開預覽時會看到",
                    )}
                    value={draft.description}
                    onChange={(event) => updateField("description", event.target.value)}
                    onBlur={() => setEditingField(null)}
                  />
                ) : (
                  <button
                    type="button"
                    className={styles.clickValue}
                    aria-label={t("examWorkspace.publish.description", "考試說明")}
                    onClick={() => setEditingField("description")}
                  >
                    <span className={styles.descValue}>
                      {draft.description.trim() || (
                        <span className={styles.placeholder}>
                          {t(
                            "examWorkspace.publish.descriptionPlaceholder",
                            "簡短說明考試範圍或注意事項，學生點開預覽時會看到",
                          )}
                        </span>
                      )}
                    </span>
                    <Edit size={14} className={styles.editCue} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className={styles.specRow}>
                <div className={styles.specLabelRow}>
                  <span className={styles.specLabel}>
                    {t("examWorkspace.publish.rules", "考試規則")}
                  </span>
                  <div className={styles.tabLinks}>
                    <button
                      type="button"
                      data-navigation=""
                      aria-pressed={!rulesPreview}
                      className={styles.tabLink}
                      onClick={() => setRulesPreview(false)}
                    >
                      {tc("button.edit", "編輯")}
                    </button>
                    <button
                      type="button"
                      data-navigation=""
                      aria-pressed={rulesPreview}
                      className={styles.tabLink}
                      onClick={() => setRulesPreview(true)}
                    >
                      {t("examWorkspace.publish.previewRules", "預覽規則")}
                    </button>
                  </div>
                </div>
                {rulesPreview ? (
                  <div className={styles.rulesPreview}>
                    {draft.rules.trim() ? (
                      <MarkdownRenderer>{draft.rules}</MarkdownRenderer>
                    ) : (
                      <span className={styles.placeholder}>
                        {t("examWorkspace.publish.rulesEmpty", "尚未填寫作答須知")}
                      </span>
                    )}
                  </div>
                ) : (
                  <textarea
                    id="settings-rules"
                    className={styles.textArea}
                    aria-label={t("examWorkspace.publish.rules", "考試規則")}
                    placeholder={t(
                      "examWorkspace.publish.rulesPlaceholder",
                      "可使用 Markdown 撰寫考場規則、可攜帶資料或繳交說明…",
                    )}
                    value={draft.rules}
                    onChange={(event) => updateField("rules", event.target.value)}
                  />
                )}
              </div>
            </div>
          </section>

          <section className={styles.section}>
            <div className={styles.sectionTitleWrap}>
              <h2 className={styles.sectionTitle}>
                {t("examWorkspace.publish.scheduleTitle", "考試時段與時長")}
              </h2>
              <p className={styles.sectionHint}>
                {t(
                  "examWorkspace.publish.scheduleHint",
                  "學生只會在開放時間內進入作答，超過結束時間將自動停止收卷。",
                )}
              </p>
            </div>
            <div className={styles.scheduleBox}>
              <div className={styles.scheduleFields}>
                <div className={styles.fieldGroup}>
                  <label htmlFor={startId} className={styles.specLabel}>
                    {t("examWorkspace.publish.startAt", "開始時間")}
                  </label>
                  <input
                    id={startId}
                    type="datetime-local"
                    className={styles.dateTimeInput}
                    value={startInput}
                    onChange={(event) => handleScheduleChange("startTime", event.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label htmlFor={endId} className={styles.specLabel}>
                    {t("examWorkspace.publish.endAt", "結束時間")}
                  </label>
                  <input
                    id={endId}
                    type="datetime-local"
                    className={styles.dateTimeInput}
                    value={endInput}
                    onChange={(event) => handleScheduleChange("endTime", event.target.value)}
                  />
                </div>
              </div>
              <div className={styles.scheduleFooter}>
                <span
                  className={styles.durationText}
                  data-tone={
                    durationMinutes !== null && durationMinutes <= 0
                      ? "danger"
                      : endsInPast
                        ? "warning"
                        : undefined
                  }
                >
                  {durationMinutes === null
                    ? t("examWorkspace.publish.scheduleUnset", "尚未設定完整起訖時間")
                    : durationMinutes <= 0
                      ? t("examWorkspace.publish.scheduleInvalidOrder", "結束時間必須晚於開始時間")
                      : endsInPast
                        ? t(
                            "examWorkspace.publish.schedulePastWarning",
                            "共 {{duration}}（結束時間早於現在，發布後會直接歸為已結束）",
                            { duration: formatExamDuration(durationMinutes, t) },
                          )
                        : t("examWorkspace.publish.scheduleDuration", "共 {{duration}}", {
                            duration: formatExamDuration(durationMinutes, t),
                          })}
                </span>
                <div className={styles.quickDurations}>
                  {QUICK_DURATIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      className={styles.quickChip}
                      onClick={() => void applyQuickDuration(mins)}
                    >
                      {t("examWorkspace.publish.quickDuration", "{{minutes}} 分鐘", {
                        minutes: mins,
                      })}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className={styles.section}>
            <div className={styles.sectionTitleWrap}>
              <h2 className={styles.sectionTitle}>
                {t("examWorkspace.publish.options", "考場規則與監控")}
              </h2>
            </div>
            <div className={styles.cardList}>
              <div className={styles.toggleRow}>
                <div className={styles.toggleMain}>
                  <div className={styles.toggleMeta}>
                    <QrCode size={16} className={styles.toggleIcon} aria-hidden="true" />
                    <div className={styles.toggleCopy}>
                      <span id={attendanceLabelId} className={styles.toggleLabel}>
                        {t("settings.attendanceCheck.label", "QR 簽到簽退")}
                      </span>
                      <span className={styles.toggleDesc}>
                        {t(
                          "examWorkspace.publish.attendanceHint",
                          "開啟後，學生須掃描教室投影 QR Code 並拍照簽到，才能開始作答。",
                        )}
                      </span>
                    </div>
                  </div>
                  <Switch
                    id="settings-attendance-check"
                    labelledBy={attendanceLabelId}
                    checked={draft.attendanceCheckEnabled}
                    onChange={(checked) => updateField("attendanceCheckEnabled", checked, true)}
                  />
                </div>
                {draft.attendanceCheckEnabled && (
                  <div className={styles.subSetting}>
                    <span className={styles.subLabel}>
                      {t("settings.attendancePhotoPolicy.label", "簽到佐證照片")}
                    </span>
                    <div className={styles.segmentGroup} role="group" aria-label={t("settings.attendancePhotoPolicy.label", "簽到佐證照片")}>
                      <button
                        type="button"
                        aria-pressed={draft.attendancePhotoPolicy === "room"}
                        className={styles.segmentOption}
                        onClick={() => updateField("attendancePhotoPolicy", "room", true)}
                      >
                        {t("settings.attendancePhotoPolicy.room", "後鏡頭現場照片")}
                      </button>
                      <button
                        type="button"
                        aria-pressed={draft.attendancePhotoPolicy === "room_and_selfie"}
                        className={styles.segmentOption}
                        onClick={() => updateField("attendancePhotoPolicy", "room_and_selfie", true)}
                      >
                        {t("settings.attendancePhotoPolicy.roomAndSelfie", "前鏡頭本人 + 後鏡頭現場")}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className={styles.toggleRow}>
                <div className={styles.toggleMain}>
                  <div className={styles.toggleMeta}>
                    <Security size={16} className={styles.toggleIcon} aria-hidden="true" />
                    <div className={styles.toggleCopy}>
                      <span id={proctorLabelId} className={styles.toggleLabel}>
                        {t("settings.enableExamMode", "防作弊監控")}
                      </span>
                      <span className={styles.toggleDesc}>
                        {t(
                          "examWorkspace.publish.proctorHint",
                          "作答前檢查全螢幕、多螢幕與螢幕分享，切出視窗時會記錄違規提示。",
                        )}
                      </span>
                    </div>
                  </div>
                  <Switch
                    id="settings-exam-mode"
                    labelledBy={proctorLabelId}
                    checked={draft.cheatDetectionEnabled}
                    onChange={(checked) => {
                      if (!checked && draft.webcamRequired) {
                        patchDraft({ cheatDetectionEnabled: false, webcamRequired: false });
                        void autoSave.saveField("cheatDetectionEnabled", false);
                        void autoSave.saveField("webcamRequired", false);
                      } else {
                        updateField("cheatDetectionEnabled", checked, true);
                      }
                    }}
                  />
                </div>
                {draft.cheatDetectionEnabled && (
                  <div className={styles.subSetting}>
                    <div className={styles.toggleMeta}>
                      <Video size={15} className={styles.toggleIcon} aria-hidden="true" />
                      <div className={styles.toggleCopy}>
                        <span id={webcamLabelId} className={styles.toggleLabel}>
                          {t("settings.anticheat.requireWebcam", "要求開啟 Webcam")}
                        </span>
                        <span className={styles.toggleDesc}>
                          {t(
                            "examWorkspace.publish.webcamHint",
                            "除了螢幕分享外，同步確認並紀錄學生前鏡頭畫面。",
                          )}
                        </span>
                      </div>
                    </div>
                    <Switch
                      id="settings-require-webcam"
                      labelledBy={webcamLabelId}
                      checked={draft.webcamRequired}
                      onChange={(checked) => updateField("webcamRequired", checked, true)}
                    />
                  </div>
                )}
              </div>

              <div className={styles.toggleRow}>
                <div className={styles.toggleMain}>
                  <div className={styles.toggleMeta}>
                    <Renew size={16} className={styles.toggleIcon} aria-hidden="true" />
                    <div className={styles.toggleCopy}>
                      <span id={rejoinLabelId} className={styles.toggleLabel}>
                        {t("settings.allowMultipleJoins", "允許斷線後重新進入")}
                      </span>
                      <span className={styles.toggleDesc}>
                        {t(
                          "examWorkspace.publish.rejoinHint",
                          "開啟後，學生重整或更換裝置仍可接續原本作答進度；關閉則為單次鎖定。",
                        )}
                      </span>
                    </div>
                  </div>
                  <Switch
                    id="settings-multi-join"
                    labelledBy={rejoinLabelId}
                    checked={draft.allowMultipleJoins}
                    onChange={(checked) => updateField("allowMultipleJoins", checked, true)}
                  />
                </div>
              </div>

              <div className={styles.toggleRow}>
                <div className={styles.toggleMain}>
                  <div className={styles.toggleMeta}>
                    <ChartColumn size={16} className={styles.toggleIcon} aria-hidden="true" />
                    <div className={styles.toggleCopy}>
                      <span id={scoreboardLabelId} className={styles.toggleLabel}>
                        {t("examWorkspace.publish.scoreboard", "考試期間顯示排行榜")}
                      </span>
                      <span className={styles.toggleDesc}>
                        {t(
                          "examWorkspace.publish.scoreboardHint",
                          "作答尚未結束前就公開即時排名；正式考建議關閉以免影響考生。",
                        )}
                      </span>
                    </div>
                  </div>
                  <Switch
                    id="settings-scoreboard"
                    labelledBy={scoreboardLabelId}
                    checked={draft.scoreboardVisibleDuringContest}
                    onChange={(checked) =>
                      updateField("scoreboardVisibleDuringContest", checked, true)
                    }
                  />
                </div>
              </div>

              {exam.contestType === "paper_exam" && (
                <div className={styles.toggleRow}>
                  <div className={styles.toggleMeta}>
                    <ListNumbered size={16} className={styles.toggleIcon} aria-hidden="true" />
                    <div className={styles.toggleCopy}>
                      <span className={styles.toggleLabel}>
                        {t("settings.questionNumbering", "題號顯示方式")}
                      </span>
                      <span className={styles.toggleDesc}>
                        {t(
                          "examWorkspace.publish.numberingHint",
                          "決定題組子題在考卷與作答導覽列顯示為巢狀或連續題號。",
                        )}
                      </span>
                    </div>
                  </div>
                  <div className={styles.numberingChoices} role="radiogroup" aria-label={t("settings.questionNumbering", "題號顯示方式")}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!draft.expandQuestionNumbers}
                      disabled={Boolean(exam.questionEditLocked)}
                      className={styles.numberingCard}
                      onClick={() => updateField("expandQuestionNumbers", false, true)}
                    >
                      <span className={styles.numberingSample}>1(a). 1(b). 2.</span>
                      <span className={styles.numberingCaption}>
                        {t("examWorkspace.publish.numberingNestedLabel", "依大題巢狀編號")}
                      </span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={draft.expandQuestionNumbers}
                      disabled={Boolean(exam.questionEditLocked)}
                      className={styles.numberingCard}
                      onClick={() => updateField("expandQuestionNumbers", true, true)}
                    >
                      <span className={styles.numberingSample}>1. 2. 3.</span>
                      <span className={styles.numberingCaption}>
                        {t("examWorkspace.publish.numberingExpandedLabel", "全文連續編號")}
                      </span>
                    </button>
                  </div>
                  {exam.questionEditLocked && (
                    <span className={styles.lockNote}>
                      <Locked size={12} aria-hidden="true" />
                      {t("examWorkspace.publish.numberingLocked", "已有學生開始作答，題號格式已鎖定")}
                    </span>
                  )}
                </div>
              )}
            </div>
          </section>

          <div className={styles.dangerRow}>
            <div className={styles.dangerCopy}>
              <span className={styles.dangerTitle}>{t("examWorkspace.publish.delete", "刪除考試")}</span>
              <span className={styles.dangerDesc}>
                {t(
                  "examWorkspace.publish.deleteHint",
                  "刪除後無法復原，題目與學生作答紀錄將一併移除。",
                )}
              </span>
            </div>
            <Button
              kind="danger"
              size="sm"
              disabled={!exam.permissions?.canDeleteContest}
              onClick={() => void handleDeleteExam()}
            >
              {tc("button.delete")}
            </Button>
          </div>
        </div>

        <div className={styles.previewRail}>
          <PublishJourneyPreview
            name={draft.name}
            contestType={exam.contestType}
            status={exam.status}
            startTime={draft.startTime}
            endTime={draft.endTime}
            questionCount={questionCount}
            canPublish={canPublish}
            presetId={presetMatch}
            config={toggleConfig}
            onGoCompose={requestStep ? () => requestStep("compose") : undefined}
          />
        </div>
      </div>

      <ConfirmDialog
        {...modalProps}
        confirmLabel={modalProps.confirmLabel ?? tc("button.confirm")}
        cancelLabel={modalProps.cancelLabel ?? tc("button.cancel")}
      />
    </div>
  );
}
