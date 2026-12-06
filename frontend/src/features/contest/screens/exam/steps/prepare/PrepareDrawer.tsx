import { useEffect, useId, useState, type ReactNode } from "react";
import {
  ChartColumn,
  Close,
  Locked,
  QrCode,
  Renew,
  Security,
  TrashCan,
  Video,
} from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { AttendancePhotoPolicy } from "@/core/entities/contest.entity";
import { formatExamDuration } from "@/features/contest/domain/examPublishConfig";
import { Switch } from "@/shared/ui/kit";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import styles from "./PrepareDashboard.module.scss";

const QUICK_DURATIONS = [50, 90, 120] as const;

export type PrepareDrawerMode = "schedule" | "info" | "security" | "options" | null;

export type PrepareModalOptionField =
  | "webcamRequired"
  | "attendanceCheckEnabled"
  | "attendancePhotoPolicy"
  | "allowMultipleJoins"
  | "scoreboardVisibleDuringContest"
  | "expandQuestionNumbers";

export interface PrepareDrawerProps {
  mode: PrepareDrawerMode;
  onClose: () => void;
  isPaper: boolean;
  questionEditLocked: boolean;
  canDeleteExam?: boolean;
  name: string;
  description: string;
  rules: string;
  startInput: string;
  endInput: string;
  durationMinutes: number | null;
  endsInPast: boolean;
  cheatDetectionEnabled: boolean;
  webcamRequired: boolean;
  attendanceCheckEnabled: boolean;
  attendancePhotoPolicy: AttendancePhotoPolicy;
  allowMultipleJoins: boolean;
  scoreboardVisibleDuringContest: boolean;
  expandQuestionNumbers: boolean;
  saveStatusNode?: ReactNode;
  onScheduleChange: (field: "startTime" | "endTime", value: string) => void;
  onApplyQuickDuration: (minutes: number) => Promise<void>;
  onUpdateText: (field: "name" | "description" | "rules", value: string) => void;
  onToggleCheatDetection: (checked: boolean) => void;
  onUpdateField: (
    field: PrepareModalOptionField,
    value: boolean | AttendancePhotoPolicy,
  ) => void;
  onDeleteExam?: () => void;
}

export function PrepareDrawer({
  mode,
  onClose,
  isPaper,
  questionEditLocked,
  canDeleteExam = false,
  name,
  description,
  rules,
  startInput,
  endInput,
  durationMinutes,
  endsInPast,
  cheatDetectionEnabled,
  webcamRequired,
  attendanceCheckEnabled,
  attendancePhotoPolicy,
  allowMultipleJoins,
  scoreboardVisibleDuringContest,
  expandQuestionNumbers,
  saveStatusNode,
  onScheduleChange,
  onApplyQuickDuration,
  onUpdateText,
  onToggleCheatDetection,
  onUpdateField,
  onDeleteExam,
}: PrepareDrawerProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const [rulesPreview, setRulesPreview] = useState(false);

  const startId = useId();
  const endId = useId();
  const nameId = useId();
  const descId = useId();
  const rulesId = useId();
  const titleId = useId();
  const proctorLabelId = useId();
  const webcamLabelId = useId();
  const attendanceLabelId = useId();
  const rejoinLabelId = useId();
  const scoreboardLabelId = useId();

  useEffect(() => {
    if (!mode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, onClose]);

  if (!mode) return null;

  const heading =
    mode === "schedule"
      ? t("examWorkspace.prepare.scheduleDrawerTitle", "調整考試時段與時長")
      : mode === "security"
        ? t("examWorkspace.prepare.securityDrawerTitle", "防作弊與簽到設定")
        : mode === "options"
          ? t("examWorkspace.prepare.optionsDrawerTitle", "考生與作答選項設定")
          : t("examWorkspace.prepare.infoDrawerTitle", "編輯考試資訊與作答規則");

  return (
    <div className={styles.drawerBackdrop} data-navigation="" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={styles.drawer}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.drawerHeader}>
          <div className={styles.drawerHeaderMeta}>
            <h2 id={titleId} className={styles.drawerTitle}>
              {heading}
            </h2>
            {saveStatusNode}
          </div>
          <button
            type="button"
            data-navigation=""
            className={styles.drawerClose}
            aria-label={tc("button.close", "關閉")}
            onClick={onClose}
          >
            <Close size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.drawerBody}>
          {mode === "schedule" && (
            <div className={styles.drawerStack}>
              <div className={styles.fieldGroup}>
                <label htmlFor={startId} className={styles.fieldLabel}>
                  {t("examWorkspace.publish.startAt", "開始時間")}
                </label>
                <input
                  id={startId}
                  type="datetime-local"
                  className={styles.textInput}
                  value={startInput}
                  onChange={(event) => onScheduleChange("startTime", event.target.value)}
                />
              </div>

              <div className={styles.fieldGroup}>
                <label htmlFor={endId} className={styles.fieldLabel}>
                  {t("examWorkspace.publish.endAt", "結束時間")}
                </label>
                <input
                  id={endId}
                  type="datetime-local"
                  className={styles.textInput}
                  value={endInput}
                  onChange={(event) => onScheduleChange("endTime", event.target.value)}
                />
              </div>

              <div className={styles.drawerDurationBlock}>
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
                <div className={styles.quickChips}>
                  {QUICK_DURATIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      className={styles.chipBtn}
                      onClick={() => void onApplyQuickDuration(mins)}
                    >
                      {t("examWorkspace.publish.quickDuration", "{{minutes}} 分鐘", {
                        minutes: mins,
                      })}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {mode === "info" && (
            <div className={styles.drawerStack}>
              <div className={styles.fieldGroup}>
                <label htmlFor={nameId} className={styles.fieldLabel}>
                  {t("examWorkspace.publish.name", "考試名稱")}
                </label>
                <input
                  id={nameId}
                  type="text"
                  className={styles.textInput}
                  value={name}
                  onChange={(event) => onUpdateText("name", event.target.value)}
                />
              </div>

              <div className={styles.fieldGroup}>
                <label htmlFor={descId} className={styles.fieldLabel}>
                  {t("examWorkspace.publish.description", "考試說明")}
                </label>
                <textarea
                  id={descId}
                  rows={3}
                  className={styles.textArea}
                  placeholder={t(
                    "examWorkspace.publish.descriptionPlaceholder",
                    "簡短說明考試範圍或注意事項，學生點開預覽時會看到",
                  )}
                  value={description}
                  onChange={(event) => onUpdateText("description", event.target.value)}
                />
              </div>

              <div className={styles.fieldGroup}>
                <div className={styles.fieldHeaderRow}>
                  <label htmlFor={rulesId} className={styles.fieldLabel}>
                    {t("examWorkspace.publish.rules", "考試規則")}
                  </label>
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
                    {rules.trim() ? (
                      <MarkdownRenderer>{rules}</MarkdownRenderer>
                    ) : (
                      <span className={styles.mutedText}>—</span>
                    )}
                  </div>
                ) : (
                  <textarea
                    id={rulesId}
                    rows={8}
                    className={styles.textArea}
                    placeholder={t(
                      "examWorkspace.publish.rulesPlaceholder",
                      "可使用 Markdown 撰寫考場規則、可攜帶資料或繳交說明…",
                    )}
                    value={rules}
                    onChange={(event) => onUpdateText("rules", event.target.value)}
                  />
                )}
              </div>

              {onDeleteExam && (
                <div className={styles.drawerDangerSection}>
                  <button
                    type="button"
                    className={styles.drawerDangerBtn}
                    disabled={!canDeleteExam}
                    onClick={onDeleteExam}
                  >
                    <TrashCan size={14} aria-hidden="true" />
                    <span>{t("examWorkspace.prepare.deleteExam", "刪除考試")}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {mode === "security" && (
            <div className={styles.switchList}>
              <div className={styles.switchRow}>
                <div className={styles.switchMain}>
                  <span id={proctorLabelId} className={styles.switchMeta}>
                    <Security size={15} aria-hidden="true" />
                    <span>{t("examWorkspace.prepare.antiCheat", "防作弊監控")}</span>
                  </span>
                  <Switch
                    id="settings-exam-mode"
                    labelledBy={proctorLabelId}
                    checked={cheatDetectionEnabled}
                    onChange={onToggleCheatDetection}
                  />
                </div>
                {cheatDetectionEnabled && (
                  <div className={styles.switchMain}>
                    <span id={webcamLabelId} className={styles.switchMeta}>
                      <Video size={14} aria-hidden="true" />
                      <span>{t("settings.anticheat.requireWebcam", "要求開啟 Webcam")}</span>
                    </span>
                    <Switch
                      id="settings-require-webcam"
                      labelledBy={webcamLabelId}
                      checked={webcamRequired}
                      onChange={(checked) => onUpdateField("webcamRequired", checked)}
                    />
                  </div>
                )}
              </div>

              <div className={styles.switchRow}>
                <div className={styles.switchMain}>
                  <span id={attendanceLabelId} className={styles.switchMeta}>
                    <QrCode size={15} aria-hidden="true" />
                    <span>{t("settings.attendanceCheck.label", "QR 簽到簽退")}</span>
                  </span>
                  <Switch
                    id="settings-attendance-check"
                    labelledBy={attendanceLabelId}
                    checked={attendanceCheckEnabled}
                    onChange={(checked) => onUpdateField("attendanceCheckEnabled", checked)}
                  />
                </div>
                {attendanceCheckEnabled && (
                  <div
                    className={styles.subSegments}
                    role="group"
                    aria-label={t("settings.attendancePhotoPolicy.label", "簽到佐證照片")}
                  >
                    <button
                      type="button"
                      aria-pressed={attendancePhotoPolicy === "room"}
                      className={styles.segmentBtn}
                      onClick={() => onUpdateField("attendancePhotoPolicy", "room")}
                    >
                      {t("settings.attendancePhotoPolicy.room", "後鏡頭現場")}
                    </button>
                    <button
                      type="button"
                      aria-pressed={attendancePhotoPolicy === "room_and_selfie"}
                      className={styles.segmentBtn}
                      onClick={() => onUpdateField("attendancePhotoPolicy", "room_and_selfie")}
                    >
                      {t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭")}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {mode === "options" && (
            <div className={styles.switchList}>
              <div className={styles.switchRow}>
                <div className={styles.switchMain}>
                  <span id={rejoinLabelId} className={styles.switchMeta}>
                    <Renew size={15} aria-hidden="true" />
                    <span>{t("settings.allowMultipleJoins", "允許斷線重入")}</span>
                  </span>
                  <Switch
                    id="settings-multi-join"
                    labelledBy={rejoinLabelId}
                    checked={allowMultipleJoins}
                    onChange={(checked) => onUpdateField("allowMultipleJoins", checked)}
                  />
                </div>
              </div>

              <div className={styles.switchRow}>
                <div className={styles.switchMain}>
                  <span id={scoreboardLabelId} className={styles.switchMeta}>
                    <ChartColumn size={15} aria-hidden="true" />
                    <span>{t("examWorkspace.publish.scoreboard", "考中顯示排行榜")}</span>
                  </span>
                  <Switch
                    id="settings-scoreboard"
                    labelledBy={scoreboardLabelId}
                    checked={scoreboardVisibleDuringContest}
                    onChange={(checked) =>
                      onUpdateField("scoreboardVisibleDuringContest", checked)
                    }
                  />
                </div>
              </div>

              {isPaper && (
                <div className={styles.switchRow}>
                  <span className={styles.fieldLabel}>
                    {t("settings.questionNumbering", "題號顯示方式")}
                  </span>
                  <div
                    className={styles.subSegments}
                    role="radiogroup"
                    aria-label={t("settings.questionNumbering", "題號顯示方式")}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!expandQuestionNumbers}
                      disabled={questionEditLocked}
                      className={styles.segmentBtn}
                      onClick={() => onUpdateField("expandQuestionNumbers", false)}
                    >
                      1(a). 1(b).
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={expandQuestionNumbers}
                      disabled={questionEditLocked}
                      className={styles.segmentBtn}
                      onClick={() => onUpdateField("expandQuestionNumbers", true)}
                    >
                      1. 2. 3.
                    </button>
                  </div>
                  {questionEditLocked && (
                    <span className={styles.lockNote}>
                      <Locked size={12} aria-hidden="true" />
                      {t("examWorkspace.publish.numberingLocked", "已有學生開始作答，題號格式已鎖定")}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className={styles.drawerFooter}>
          <button
            type="button"
            data-navigation=""
            className={styles.modalDoneBtn}
            onClick={onClose}
          >
            {t("examWorkspace.prepare.done", "完成")}
          </button>
        </div>
      </div>
    </div>
  );
}
