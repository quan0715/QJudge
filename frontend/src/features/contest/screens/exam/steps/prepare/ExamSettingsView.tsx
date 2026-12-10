import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { computeExamDurationMinutes, formatExamDuration } from "@/features/contest/domain/examPublishConfig";
import { ChevronDown } from "@carbon/icons-react";
import { InlineText, TextArea } from "@/shared/ui/kit";
import { changedSetting, previewPageFor, type PreviewPage, type SettingFocus } from "./prepareModel";
import { ScheduleEditor } from "./ScheduleEditor";
import { SettingCell } from "./SettingCell";
import { StudentPreview } from "./StudentPreview";
import type { PrepareSettings } from "./usePrepareSettings";
import styles from "./ExamSettings.module.scss";


const noop = () => {};

type ExamSettingsViewProps = {
  contest: ContestDetail;
  settings: PrepareSettings;
  focus: SettingFocus | null;
  onFocus(focus: SettingFocus | null): void;
};

/** The exam settings page: every setting edited in place, what students read first, beside what students will see. */
export function ExamSettingsView({ contest, settings, focus, onFocus }: ExamSettingsViewProps) {
  const { t } = useTranslation("contest");
  const draft = settings.draft;
  // The preview follows the last setting focused or changed; a tab the teacher picks holds until the next one.
  const [seen, setSeen] = useState({ draft, focus });
  const [touched, setTouched] = useState<SettingFocus | null>(focus);
  const [pickedPage, setPickedPage] = useState<PreviewPage | null>(null);
  if (draft !== seen.draft || focus !== seen.focus) {
    const next = focus !== seen.focus ? focus : seen.draft && draft ? changedSetting(seen.draft, draft) : null;
    setSeen({ draft, focus });
    if (next) {
      setTouched(next);
      setPickedPage(null);
    }
  }
  if (!draft) return null;
  const page = pickedPage ?? (touched ? previewPageFor(touched, contest.contestType) : "home");
  const isPaper = contest.contestType === "paper_exam";
  const set = settings.updateField;
  const path = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.path." + key, fallback, options);
  const focusProps = (key: SettingFocus) => ({ focused: focus === key, onFocus: () => { if (focus !== key) onFocus(key); } });

  const rulesLabel = t("examWorkspace.publish.rules", "考試規則");
  const rulesOpen = focus === "rules";
  const firstRule = draft.rules.split("\n").find((line) => line.trim())?.trim();
  const minutes = computeExamDurationMinutes(draft.startTime, draft.endTime);
  const invalid = minutes !== null && minutes <= 0;
  const segment = <T,>(label: string, options: { value: T; label: string }[], current: T, onPick: (value: T) => void) => (
    <div className={styles.segments} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button key={option.label} type="button" role="radio" aria-checked={current === option.value} onClick={() => onPick(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className={styles.page}>
      <div className={styles.settings}>
        <section aria-labelledby="settings-notice">
          <h2 id="settings-notice" className={styles.group}>{path("groupNotice", "學生須知")}</h2>
          <div className={styles.cells}>
            <SettingCell wide hideLabel label={t("examWorkspace.publish.name", "考試名稱")} focused={focus === "name" || focus === "description"} onFocus={noop}>
              <InlineText variant="title" label={t("examWorkspace.publish.name", "考試名稱")} value={draft.name}
                onFocus={focusProps("name").onFocus} onChange={(value) => set("name", value)} />
              <InlineText multiline label={t("examWorkspace.publish.description", "考試說明")} value={draft.description}
                onFocus={focusProps("description").onFocus} onChange={(value) => set("description", value)} />
            </SettingCell>
            <SettingCell wide hideLabel label={rulesLabel} focused={rulesOpen} onFocus={noop}>
              <button type="button" data-navigation="" className={styles.fold} aria-expanded={rulesOpen}
                onClick={() => onFocus(rulesOpen ? null : "rules")}>
                <span className={styles.cellLabel}>{rulesLabel}</span>
                {!rulesOpen && <span className={styles.foldPreview} data-off={!firstRule || undefined}>{firstRule || path("none", "沒有")}</span>}
                <ChevronDown size={16} aria-hidden="true" className={styles.foldIcon} />
              </button>
              {rulesOpen && (
                <TextArea hideLabel label={rulesLabel} rows={10} value={draft.rules}
                  onChange={(event) => set("rules", event.target.value)} />
              )}
            </SettingCell>
          </div>
        </section>

        <section aria-labelledby="settings-time">
          <h2 id="settings-time" className={styles.group}>{path("schedule", "時段")}</h2>
          <div className={styles.cells}>
            <SettingCell wide hideLabel label={path("schedule", "時段")} {...focusProps("schedule")}>
              <ScheduleEditor startInput={settings.startInput} endInput={settings.endInput} invalid={invalid}
                duration={minutes !== null && minutes > 0 ? formatExamDuration(minutes, t) : undefined}
                open={focus === "schedule"} onOpen={() => onFocus("schedule")}
                onChange={settings.changeSchedule} onWindow={(start, end) => void settings.changeWindow(start, end)}
                onQuick={(value) => void settings.applyQuickDuration(value)} />
            </SettingCell>
          </div>
        </section>

        <section aria-labelledby="settings-room">
          <h2 id="settings-room" className={styles.group}>{path("groupRoom", "作答環境")}</h2>
          <div className={styles.cells}>
            <SettingCell label={t("examWorkspace.prepare.antiCheat", "防作弊監控")} {...focusProps("cheat")}
              toggle={{ checked: draft.cheatDetectionEnabled, onChange: settings.toggleCheatDetection }} />
            <SettingCell label={t("settings.anticheat.requireWebcam", "要求開啟 Webcam")} {...focusProps("webcam")}
              toggle={{ checked: draft.webcamRequired, disabled: !draft.cheatDetectionEnabled, onChange: (checked) => set("webcamRequired", checked, true) }} />
            <SettingCell label={t("settings.attendanceCheck.label", "QR 簽到簽退")} {...focusProps("attendance")}
              toggle={{ checked: draft.attendanceCheckEnabled, onChange: (checked) => set("attendanceCheckEnabled", checked, true) }}>
              {draft.attendanceCheckEnabled && segment(t("settings.attendancePhotoPolicy.label", "簽到佐證照片"), [
                { value: "room" as const, label: t("settings.attendancePhotoPolicy.room", "後鏡頭現場") },
                { value: "room_and_selfie" as const, label: t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭") },
              ], draft.attendancePhotoPolicy, (value) => set("attendancePhotoPolicy", value, true))}
            </SettingCell>
            <SettingCell label={t("settings.allowMultipleJoins", "允許斷線重入")} {...focusProps("rejoin")}
              toggle={{ checked: draft.allowMultipleJoins, onChange: (checked) => set("allowMultipleJoins", checked, true) }} />
            <SettingCell wide label={t("examWorkspace.publish.scoreboard", "考中顯示排行榜")} {...focusProps("scoreboard")}
              toggle={{ checked: draft.scoreboardVisibleDuringContest, onChange: (checked) => set("scoreboardVisibleDuringContest", checked, true) }} />
            {isPaper && (
              <SettingCell wide inline label={t("settings.questionNumbering", "題號")} {...focusProps("numbering")}>
                {segment(t("settings.questionNumbering", "題號"), [
                  { value: false, label: "1(a). 1(b)." },
                  { value: true, label: "1. 2. 3." },
                ], draft.expandQuestionNumbers, (value) => set("expandQuestionNumbers", value, true))}
              </SettingCell>
            )}
          </div>
        </section>
      </div>
      <aside className={styles.preview} aria-label={path("studentSees", "學生看到")}>
        <StudentPreview draft={draft} contestType={contest.contestType} page={page} onPage={setPickedPage} />
      </aside>
    </div>
  );
}
