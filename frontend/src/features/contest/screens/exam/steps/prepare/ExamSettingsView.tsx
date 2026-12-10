import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail, ExamPaper } from "@/core/entities/contest.entity";
import { computeExamDurationMinutes, formatExamDuration } from "@/features/contest/domain/examPublishConfig";
import { Button, TextArea, TextInput } from "@/shared/ui/kit";
import { changedSetting, formatTicketEndpoint, previewPageFor, type PreviewPage, type SettingFocus } from "./prepareModel";
import { SettingCell } from "./SettingCell";
import { StudentPreview, type PreviewArea } from "./StudentPreview";
import type { PrepareSettings } from "./usePrepareSettings";
import styles from "./ExamSettings.module.scss";

const QUICK_DURATIONS = [50, 90, 120] as const;

const PREVIEW_AREA: Record<SettingFocus, PreviewArea> = {
  schedule: "schedule", name: "title", description: "description", rules: "rules",
  cheat: "checks", webcam: "checks", rejoin: "rejoin", attendance: "attend", numbering: "paper", scoreboard: "board",
};

type ExamSettingsViewProps = {
  contest: ContestDetail;
  paper: ExamPaper | null;
  settings: PrepareSettings;
  focus: SettingFocus | null;
  onFocus(focus: SettingFocus | null): void;
};

/** The exam settings page: every setting as a cell that opens in place, beside what students will see. */
export function ExamSettingsView({ contest, paper, settings, focus, onFocus }: ExamSettingsViewProps) {
  const { t, i18n } = useTranslation("contest");
  const draft = settings.draft;
  // The preview follows the last setting focused or changed; a tab the teacher picks holds until the next one.
  const [seen, setSeen] = useState({ draft, focus });
  const [touched, setTouched] = useState<{ focus: SettingFocus | null; seq: number }>({ focus, seq: 0 });
  const [pickedPage, setPickedPage] = useState<PreviewPage | null>(null);
  if (draft !== seen.draft || focus !== seen.focus) {
    const next = focus !== seen.focus ? focus : seen.draft && draft ? changedSetting(seen.draft, draft) : null;
    setSeen({ draft, focus });
    if (next) {
      setTouched((previous) => ({ focus: next, seq: previous.seq + 1 }));
      setPickedPage(null);
    }
  }
  if (!draft) return null;
  const page = pickedPage ?? (touched.focus ? previewPageFor(touched.focus) : "home");
  const flash = touched.focus && touched.seq > 0 ? { area: PREVIEW_AREA[touched.focus], seq: touched.seq } : null;
  const isPaper = contest.contestType === "paper_exam";
  const set = settings.updateField;
  const path = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.path." + key, fallback, options);
  const focusProps = (key: SettingFocus) => ({ focused: focus === key, onFocus: () => onFocus(focus === key ? null : key) });

  const start = formatTicketEndpoint(draft.startTime, i18n.language);
  const end = formatTicketEndpoint(draft.endTime, i18n.language);
  const minutes = computeExamDurationMinutes(draft.startTime, draft.endTime);
  const invalid = minutes !== null && minutes <= 0;
  const date = (endpoint: NonNullable<typeof start>) => endpoint.date.slice(5) + (endpoint.weekday ? "（" + endpoint.weekday + "）" : "");
  const photo = draft.attendancePhotoPolicy === "room_and_selfie"
    ? t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭") : t("settings.attendancePhotoPolicy.room", "後鏡頭現場");
  const ruleLines = draft.rules.split("\n").filter((line) => line.trim()).length;
  const descriptionLine = draft.description.split("\n").find((line) => line.trim())?.trim();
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
        <section aria-labelledby="settings-time">
          <h2 id="settings-time" className={styles.group}>{path("groupTime", "時間")}</h2>
          <div className={styles.cells}>
            <SettingCell wide label={path("schedule", "時段")} {...focusProps("schedule")} off={!start || !end}
              value={
                <span className={styles.window}>
                  <span className={styles.windowFigures} data-tone={!start || !end ? "unset" : invalid ? "danger" : undefined}>
                    <span>{start?.time ?? "??:??"}</span><span aria-hidden="true"> → </span><span>{end?.time ?? "??:??"}</span>
                  </span>
                  <span className={styles.windowMeta}>
                    {start && end ? date(start) + (start.date !== end.date ? " – " + date(end) : "") : "??/??（?）"}
                    {minutes !== null && minutes > 0 ? " · " + formatExamDuration(minutes, t) : ""}
                  </span>
                </span>
              }>
              <div className={styles.fieldRow}>
                <TextInput type="datetime-local" label={t("examWorkspace.publish.startAt", "開始時間")} value={settings.startInput}
                  onChange={(event) => settings.changeSchedule("startTime", event.target.value)} />
                <TextInput type="datetime-local" label={t("examWorkspace.publish.endAt", "結束時間")} value={settings.endInput}
                  error={invalid ? t("examWorkspace.publish.scheduleInvalidOrder", "結束時間必須晚於開始時間") : undefined}
                  onChange={(event) => settings.changeSchedule("endTime", event.target.value)} />
              </div>
              <div className={styles.quick}>
                {QUICK_DURATIONS.map((value) => (
                  <Button key={value} size="sm" onClick={() => void settings.applyQuickDuration(value)}>
                    {t("examWorkspace.publish.quickDuration", "{{minutes}} 分鐘", { minutes: value })}
                  </Button>
                ))}
              </div>
            </SettingCell>
          </div>
        </section>

        <section aria-labelledby="settings-room">
          <h2 id="settings-room" className={styles.group}>{path("groupRoom", "作答環境")}</h2>
          <div className={styles.cells}>
            <SettingCell label={t("examWorkspace.prepare.antiCheat", "防作弊監控")} {...focusProps("cheat")}
              value={draft.cheatDetectionEnabled ? path("on", "開啟") : path("off", "關閉")} off={!draft.cheatDetectionEnabled}
              toggle={{ checked: draft.cheatDetectionEnabled, onChange: settings.toggleCheatDetection }} />
            <SettingCell label={t("settings.anticheat.requireWebcam", "要求開啟 Webcam")} {...focusProps("webcam")}
              value={draft.webcamRequired ? path("required", "需要") : path("notRequired", "不需要")} off={!draft.webcamRequired}
              toggle={{ checked: draft.webcamRequired, disabled: !draft.cheatDetectionEnabled, onChange: (checked) => set("webcamRequired", checked, true) }} />
            <SettingCell label={t("settings.attendanceCheck.label", "QR 簽到簽退")} {...focusProps("attendance")}
              value={draft.attendanceCheckEnabled ? "QR・" + photo : path("attendanceOff", "不簽到")} off={!draft.attendanceCheckEnabled}
              toggle={{ checked: draft.attendanceCheckEnabled, onChange: (checked) => set("attendanceCheckEnabled", checked, true) }}>
              {draft.attendanceCheckEnabled && segment(t("settings.attendancePhotoPolicy.label", "簽到佐證照片"), [
                { value: "room" as const, label: t("settings.attendancePhotoPolicy.room", "後鏡頭現場") },
                { value: "room_and_selfie" as const, label: t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭") },
              ], draft.attendancePhotoPolicy, (value) => set("attendancePhotoPolicy", value, true))}
            </SettingCell>
            <SettingCell label={t("settings.allowMultipleJoins", "允許斷線重入")} {...focusProps("rejoin")}
              value={draft.allowMultipleJoins ? path("allowed", "可") : path("denied", "不可")} off={!draft.allowMultipleJoins}
              toggle={{ checked: draft.allowMultipleJoins, onChange: (checked) => set("allowMultipleJoins", checked, true) }} />
            <SettingCell label={t("examWorkspace.publish.scoreboard", "考中顯示排行榜")} {...focusProps("scoreboard")}
              value={draft.scoreboardVisibleDuringContest ? path("shown", "顯示") : path("hidden", "不顯示")} off={!draft.scoreboardVisibleDuringContest}
              toggle={{ checked: draft.scoreboardVisibleDuringContest, onChange: (checked) => set("scoreboardVisibleDuringContest", checked, true) }} />
            {isPaper && (
              <SettingCell label={t("settings.questionNumbering", "題號")} {...focusProps("numbering")}
                value={draft.expandQuestionNumbers ? "1. 2. 3." : "1(a). 1(b)."}>
                {segment(t("settings.questionNumbering", "題號"), [
                  { value: false, label: "1(a). 1(b)." },
                  { value: true, label: "1. 2. 3." },
                ], draft.expandQuestionNumbers, (value) => set("expandQuestionNumbers", value, true))}
              </SettingCell>
            )}
          </div>
        </section>

        <section aria-labelledby="settings-notice">
          <h2 id="settings-notice" className={styles.group}>{path("groupNotice", "學生須知")}</h2>
          <div className={styles.cells}>
            <SettingCell wide label={t("examWorkspace.publish.name", "考試名稱")} {...focusProps("name")}
              value={draft.name.trim() || "—"} off={!draft.name.trim()}>
              <TextInput hideLabel label={t("examWorkspace.publish.name", "考試名稱")} value={draft.name}
                onChange={(event) => set("name", event.target.value)} />
            </SettingCell>
            <SettingCell wide label={t("examWorkspace.publish.description", "考試說明")} {...focusProps("description")}
              value={descriptionLine || path("none", "沒有")} off={!descriptionLine}>
              <TextArea hideLabel label={t("examWorkspace.publish.description", "考試說明")} rows={3} value={draft.description}
                onChange={(event) => set("description", event.target.value)} />
            </SettingCell>
            <SettingCell wide label={t("examWorkspace.publish.rules", "考試規則")} {...focusProps("rules")}
              value={ruleLines > 0 ? path("ruleLines", "{{count}} 行", { count: ruleLines }) : path("none", "沒有")} off={ruleLines === 0}>
              <TextArea hideLabel label={t("examWorkspace.publish.rules", "考試規則")} rows={8} value={draft.rules}
                onChange={(event) => set("rules", event.target.value)} />
            </SettingCell>
          </div>
        </section>
      </div>
      <aside className={styles.preview} aria-label={path("studentSees", "學生看到")}>
        <StudentPreview draft={draft} contest={contest} paper={paper} page={page} onPage={setPickedPage} flash={flash} />
      </aside>
    </div>
  );
}
