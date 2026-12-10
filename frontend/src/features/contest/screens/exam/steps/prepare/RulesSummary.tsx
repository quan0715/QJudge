import { useTranslation } from "react-i18next";
import type { SettingFocus } from "./prepareModel";
import { StepRow, StepToggle } from "./PrepareSteps";
import type { PublishDraft } from "./usePrepareSettings";
import styles from "./PrepareSteps.module.scss";

type RulesSummaryProps = {
  draft: PublishDraft;
  isPaper: boolean;
  done: boolean;
  /** Opens the exam settings, on one setting when the teacher picked a cell. */
  onOpen(focus?: SettingFocus): void;
};

/** Step three: how the exam runs, one cell per setting with its current value; each cell opens the settings page on it. */
export function RulesSummary({ draft, isPaper, done, onOpen }: RulesSummaryProps) {
  const { t } = useTranslation("contest");
  const path = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.path." + key, fallback, options);
  const ruleLines = draft.rules.split("\n").filter((line) => line.trim()).length;

  const cells: { focus: SettingFocus; label: string; value: string; off: boolean }[] = [
    {
      focus: "cheat",
      label: path("cellCheat", "防作弊"),
      value: draft.cheatDetectionEnabled
        ? path("on", "開啟") + (draft.webcamRequired ? "・" + path("antiCheatWebcam", "需要 Webcam") : "")
        : path("off", "關閉"),
      off: !draft.cheatDetectionEnabled,
    },
    {
      focus: "attendance",
      label: path("cellAttendance", "簽到"),
      value: draft.attendanceCheckEnabled
        ? "QR・" + (draft.attendancePhotoPolicy === "room_and_selfie"
          ? t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭") : t("settings.attendancePhotoPolicy.room", "後鏡頭現場"))
        : path("attendanceOff", "不簽到"),
      off: !draft.attendanceCheckEnabled,
    },
    { focus: "rejoin", label: path("cellRejoin", "斷線重入"), value: draft.allowMultipleJoins ? path("allowed", "可") : path("denied", "不可"), off: !draft.allowMultipleJoins },
    {
      focus: "scoreboard",
      label: path("cellScoreboard", "考中排行榜"),
      value: draft.scoreboardVisibleDuringContest ? path("shown", "顯示") : path("hidden", "不顯示"),
      off: !draft.scoreboardVisibleDuringContest,
    },
    ...(isPaper ? [{ focus: "numbering" as const, label: path("cellNumbering", "題號"), value: draft.expandQuestionNumbers ? "1. 2. 3." : "1(a). 1(b).", off: false }] : []),
    { focus: "rules", label: path("cellRules", "考試規則"), value: ruleLines > 0 ? path("ruleLines", "{{count}} 行", { count: ruleLines }) : path("none", "沒有"), off: ruleLines === 0 },
    { focus: "name", label: path("cellName", "考試名稱"), value: draft.name.trim() || "—", off: !draft.name.trim() },
  ];

  return (
    <StepRow index={3} title={path("rules", "考場規則")} done={done} current={false}
      aside={<StepToggle onClick={() => onOpen()}>{path("openSettings", "考試設定")} →</StepToggle>}>
      <ul className={styles.cells}>
        {cells.map((cell) => (
          <li key={cell.focus}>
            <button type="button" data-navigation="" className={styles.cell} onClick={() => onOpen(cell.focus)}>
              <span className={styles.cellLabel}>{cell.label}</span>
              <span className={styles.cellValue} data-off={cell.off || undefined}>{cell.value}</span>
            </button>
          </li>
        ))}
      </ul>
    </StepRow>
  );
}
