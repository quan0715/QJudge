import { useTranslation } from "react-i18next";
import { Button, InlineText, TextArea } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import type { IssueKind, PaperTile } from "./prepareModel";
import { SettingCell } from "./SettingCell";
import type { PrepareSettings, PublishDraft } from "./usePrepareSettings";
import styles from "./PrepareBlocks.module.scss";

function usePath() {
  const { t } = useTranslation("contest");
  return (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.path." + key, fallback, options);
}

/** The folded exam: its name and what students read about it. */
export function IntroSummary({ draft }: { draft: PublishDraft }) {
  return (
    <>
      <p className={styles.name}>{draft.name.trim() || "—"}</p>
      {draft.description.trim() && <p className={styles.description}>{draft.description}</p>}
    </>
  );
}

/** The exam's name and description edited as they read, and the rules students agree to. */
export function IntroEditor({ draft, settings }: { draft: PublishDraft; settings: PrepareSettings }) {
  const { t } = useTranslation("contest");
  const set = settings.updateField;
  return (
    <div className={styles.intro}>
      <InlineText variant="title" label={t("examWorkspace.publish.name", "考試名稱")} value={draft.name} onChange={(value) => set("name", value)} />
      <InlineText multiline label={t("examWorkspace.publish.description", "考試說明")} value={draft.description}
        onChange={(value) => set("description", value)} />
      <TextArea label={t("examWorkspace.publish.rules", "考試規則")} rows={8} value={draft.rules}
        onChange={(event) => set("rules", event.target.value)} />
    </div>
  );
}

/** The folded paper: how many questions and points, and how many still need fixing. */
export function PaperSummary({ count, totalScore, fixes }: { count: number; totalScore: number; fixes: number }) {
  const { t } = useTranslation("contest");
  const path = usePath();
  if (count === 0) return <p className={styles.meta}>{t("examWorkspace.prepare.stage.noQuestions", "還沒有題目")}</p>;
  return (
    <p className={styles.paperLine}>
      <span>
        {path("questionCount", "{{count}} 題", { count })}
        {totalScore > 0 ? " · " + t("examWorkspace.overview.fullMark", "滿分 {{score}}", { score: formatScoreCompact(totalScore) }) : ""}
      </span>
      {fixes > 0 && <span className={styles.warning}>{t("examWorkspace.prepare.stage.issues", "{{count}} 題待修正", { count: fixes })}</span>}
    </p>
  );
}

type PaperEditorProps = {
  tiles: PaperTile[];
  count: number;
  issueLabel(kind: IssueKind): string;
  /** Opens one question in the editor, or the editor itself. */
  onCompose(questionId?: string): void;
  /** A paper question opens on its own; the coding editor opens whole. */
  opensQuestion: boolean;
};

/** The paper as a list, as a table of contents reads: number, the prompt's first line, and its points or what needs fixing. */
export function PaperEditor({ tiles, count, issueLabel, onCompose, opensQuestion }: PaperEditorProps) {
  const path = usePath();
  if (count === 0) {
    return <Button kind="primary" data-navigation="" onClick={() => onCompose()}>{path("startComposing", "開始出題")}</Button>;
  }
  return (
    <div className={styles.paper}>
      <ol className={styles.questions} aria-label={path("questionList", "題目")}>
        {tiles.map((tile) => {
          const flagged = tile.issues.length > 0;
          return (
            <li key={tile.id}>
              <button type="button" data-navigation="" className={styles.question} data-issue={flagged || undefined}
                data-uncounted={!tile.counted || undefined} onClick={() => onCompose(opensQuestion ? tile.id : undefined)}>
                <span className={styles.questionLabel}>{tile.label}</span>
                <span className={styles.questionTitle}>{tile.title}</span>
                {flagged && <span className={styles.warning}>{tile.issues.map(issueLabel).join("、")}</span>}
                <span className={styles.questionScore}>{formatScoreCompact(tile.score)} 分</span>
              </button>
            </li>
          );
        })}
      </ol>
      <button type="button" data-navigation="" className={styles.link} onClick={() => onCompose()}>{path("editQuestions", "編輯題目")} →</button>
    </div>
  );
}

type VenueCellsProps = {
  draft: PublishDraft;
  isPaper: boolean;
  /** Open, each cell takes its switch or choice; folded, it reads its state in the same place. */
  settings?: PrepareSettings;
};

/** The room settings as cells, the same cells folded and open, so the block keeps its shape: folded they read on or off, open they flip. */
export function VenueCells({ draft, isPaper, settings }: VenueCellsProps) {
  const { t } = useTranslation("contest");
  const path = usePath();
  const set = settings?.updateField;
  const state = (on: boolean, text?: string) => settings ? undefined : { on, text: text ?? (on ? path("on", "開啟") : path("off", "關閉")) };
  const flip = (checked: boolean, disabled: boolean | undefined, onChange: (checked: boolean) => void) =>
    settings ? { checked, disabled, onChange } : undefined;
  const photoLabel = draft.attendancePhotoPolicy === "room_and_selfie"
    ? t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭") : t("settings.attendancePhotoPolicy.room", "後鏡頭現場");
  const numbering = draft.expandQuestionNumbers ? "1. 2. 3." : "1(a). 1(b).";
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
    <div className={styles.cells}>
      <SettingCell label={t("examWorkspace.prepare.antiCheat", "防作弊監控")} value={state(draft.cheatDetectionEnabled)}
        toggle={flip(draft.cheatDetectionEnabled, false, (checked) => settings?.toggleCheatDetection(checked))} />
      <SettingCell label={t("settings.anticheat.requireWebcam", "要求開啟 Webcam")} value={state(draft.cheatDetectionEnabled && draft.webcamRequired)}
        toggle={flip(draft.webcamRequired, !draft.cheatDetectionEnabled, (checked) => set?.("webcamRequired", checked, true))} />
      <SettingCell label={t("settings.attendanceCheck.label", "QR 簽到簽退")}
        value={state(draft.attendanceCheckEnabled, draft.attendanceCheckEnabled ? path("on", "開啟") + "・" + photoLabel : undefined)}
        toggle={flip(draft.attendanceCheckEnabled, false, (checked) => set?.("attendanceCheckEnabled", checked, true))}>
        {settings && draft.attendanceCheckEnabled && segment(t("settings.attendancePhotoPolicy.label", "簽到佐證照片"), [
          { value: "room" as const, label: t("settings.attendancePhotoPolicy.room", "後鏡頭現場") },
          { value: "room_and_selfie" as const, label: t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭") },
        ], draft.attendancePhotoPolicy, (value) => set?.("attendancePhotoPolicy", value, true))}
      </SettingCell>
      <SettingCell label={t("settings.allowMultipleJoins", "允許斷線重入")} value={state(draft.allowMultipleJoins)}
        toggle={flip(draft.allowMultipleJoins, false, (checked) => set?.("allowMultipleJoins", checked, true))} />
      <SettingCell wide={!isPaper} label={t("examWorkspace.publish.scoreboard", "考中顯示排行榜")} value={state(draft.scoreboardVisibleDuringContest)}
        toggle={flip(draft.scoreboardVisibleDuringContest, false, (checked) => set?.("scoreboardVisibleDuringContest", checked, true))} />
      {isPaper && (
        <SettingCell label={t("settings.questionNumbering", "題號")} value={state(true, numbering)}
          aside={settings && segment(t("settings.questionNumbering", "題號"), [
            { value: false, label: "1(a). 1(b)." },
            { value: true, label: "1. 2. 3." },
          ], draft.expandQuestionNumbers, (value) => set?.("expandQuestionNumbers", value, true))} />
      )}
    </div>
  );
}
