import { InstructionTranslations } from "@/features/contest/components/translations/InstructionTranslations";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckmarkFilled, ErrorFilled as MisuseOutline } from "@popcornt/ui";
import { Button, InlineText, SegmentedChoice } from "@/shared/ui/kit";
import { MarkdownInput } from "@/shared/ui/markdown";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import type { IssueKind, PaperTile } from "./prepareModel";
import { useRequestExamStep } from "../../ExamWorkspaceSlots";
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
export function IntroEditor({ contestId, draft, settings }: { contestId: string; draft: PublishDraft; settings: PrepareSettings }) {
  const { t } = useTranslation("contest");
  const set = settings.updateField;
  // Once the editor is open it stays, so clearing the text to retype it does not close the box under the cursor.
  const [opened, setOpened] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!opened && draft.rules.trim()) setOpened(true);
  const rulesLabel = t("examWorkspace.publish.rules", "考試規則");
  return (
    <div className={styles.intro}>
      <InlineText variant="title" label={t("examWorkspace.publish.name", "考試名稱")} value={draft.name} onChange={(value) => set("name", value)} />
      <InlineText multiline label={t("examWorkspace.publish.description", "考試說明")} value={draft.description}
        onChange={(value) => set("description", value)} />
      {opened || adding
        // Until there are rules, one line with a way to start them; the editor takes its place once there is something to edit.
        ? <MarkdownInput label={rulesLabel} value={draft.rules} autoFocus={adding} onChange={(value) => set("rules", value)} />
        : (
          <div className={styles.rulesEmpty}>
            <span className={styles.rulesEmptyLabel}>{rulesLabel}</span>
            <TextAction label={t("examWorkspace.publish.rulesAdd", "新增考試規則")} onClick={() => setAdding(true)} />
          </div>
        )}
      {(draft.rules.trim() || draft.description.trim()) && (
        <InstructionTranslations key={JSON.stringify([contestId, draft.description, draft.rules])}
          contestId={contestId} flush={settings.flush} />
      )}
    </div>
  );
}

/** A translated phrase with its number set as a figure and the words around it small, so "15 題" reads like the window's times. */
function Figure({ text, value }: { text: string; value: string }) {
  const at = text.indexOf(value);
  if (at < 0) return <span className={styles.figureUnit}>{text}</span>;
  return (
    <span>
      {at > 0 && <span className={styles.figureUnit}>{text.slice(0, at)}</span>}
      <span className={styles.figure}>{value}</span>
      {at + value.length < text.length && <span className={styles.figureUnit}>{text.slice(at + value.length)}</span>}
    </span>
  );
}

/** The paper in figures: how many questions and points, and how many still need fixing. */
export function PaperSummary({ count, totalScore, fixes, typeLabel }: {
  count: number; totalScore: number; fixes: number;
  /** Paper or coding, read under the figures. */
  typeLabel: string;
}) {
  const { t } = useTranslation("contest");
  const path = usePath();
  if (count === 0) return <p className={styles.meta}>{typeLabel + " · " + t("examWorkspace.prepare.stage.noQuestions", "還沒有題目")}</p>;
  const score = formatScoreCompact(totalScore);
  return (
    <div className={styles.window}>
      <p className={styles.paperFigures}>
        <Figure text={path("questionCount", "{{count}} 題", { count })} value={String(count)} />
        {totalScore > 0 && <>
          <span className={styles.figureUnit}> · </span>
          <Figure text={t("examWorkspace.overview.fullMark", "滿分 {{score}}", { score })} value={score} />
        </>}
      </p>
      <span className={styles.meta}>
        {typeLabel}
        {fixes > 0 && <>{" · "}<span className={styles.warning}>{t("examWorkspace.prepare.stage.issues", "{{count}} 題待修正", { count: fixes })}</span></>}
      </span>
    </div>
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

/** A quiet text action, such as a way to the tab or workspace that changes something. */
export function TextAction({ label, onClick, disabled }: { label: string; onClick(): void; disabled?: boolean }) {
  return <button type="button" data-navigation="" disabled={disabled} className={styles.link} onClick={onClick}>{label}</button>;
}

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
    </div>
  );
}

/** Short choices as words, the picked one lit. */
function Segments<T>({ label, describedBy, options, current, onPick }: {
  label: string;
  describedBy?: string;
  /** A hint, such as the format a choice gives, reads muted after its name. */
  options: { value: T; label: string; hint?: string }[];
  current: T | undefined;
  onPick(value: T): void;
}) {
  return (
    <SegmentedChoice<T | undefined>
      label={label}
      describedBy={describedBy}
      options={options}
      value={current}
      variant="underline"
      onChange={value => { if (value !== undefined) onPick(value); }}
    />
  );
}

/** Whether a group's questions keep the group's number or count on in order, a setting of the paper rather than the room. */
export function NumberingChoice({ label, draft, settings }: { label: string; draft: PublishDraft; settings: PrepareSettings }) {
  const { t } = useTranslation("contest");
  const path = usePath();
  const descriptionId = useId();
  return (
    <div className={styles.choice}>
      <Segments label={label} describedBy={descriptionId} current={draft.expandQuestionNumbers}
        options={[
          { value: false, label: path("numberingNested", "沿用題組"), hint: "1(a). 1(b)." },
          { value: true, label: path("numberingExpanded", "依序編號"), hint: "1. 2. 3." },
        ]}
        onPick={(value) => settings.updateField("expandQuestionNumbers", value, true)} />
      <p id={descriptionId} className={styles.cellDescription}>
        {t("examWorkspace.publish.numberingHint", "決定題組子題在考卷與作答導覽列顯示為巢狀或連續題號。")}
      </p>
    </div>
  );
}

/** The room settings as cells, each with its switch, what it does, and any choice it opens. */
export function VenueCells({ draft, settings }: { draft: PublishDraft; settings: PrepareSettings }) {
  const { t } = useTranslation("contest");
  const set = settings.updateField;
  const hint = (key: string, fallback: string) => t("examWorkspace.publish." + key, fallback);
  return (
    <>
      <SettingCell label={t("examWorkspace.prepare.antiCheat", "防作弊監控")}
        description={hint("proctorHint", "作答前檢查全螢幕、多螢幕與螢幕分享，切出視窗時會記錄違規提示。")}
        toggle={{ checked: draft.cheatDetectionEnabled, onChange: (checked) => settings.toggleCheatDetection(checked) }} />
      <SettingCell label={t("settings.anticheat.requireWebcam", "要求開啟 Webcam")}
        description={hint("webcamHint", "除了螢幕分享外，同步確認並紀錄學生前鏡頭畫面。")}
        toggle={{ checked: draft.webcamRequired, disabled: !draft.cheatDetectionEnabled, onChange: (checked) => set("webcamRequired", checked, true) }} />
      <SettingCell wide={!!draft.individualDurationMinutes} label={t("settings.allowMultipleJoins", "允許斷線重入")}
        description={hint("rejoinHint", "開啟後，學生重整或更換裝置仍可接續原本作答進度；關閉則為單次鎖定。")}
        toggle={{ checked: draft.allowMultipleJoins, onChange: (checked) => set("allowMultipleJoins", checked, true) }} />
      {!draft.individualDurationMinutes && (
        <SettingCell label={t("examWorkspace.publish.scoreboard", "考中顯示排行榜")}
          description={hint("scoreboardHint", "作答尚未結束前就公開即時排名；正式考建議關閉以免影響考生。")}
          toggle={{ checked: draft.scoreboardVisibleDuringContest, onChange: (checked) => set("scoreboardVisibleDuringContest", checked, true) }} />
      )}
    </>
  );
}

// Older exams can still require a staff check before starting. Never change that gate on load.
function attendanceMode(draft: PublishDraft) {
  return draft.attendancePatrol ? "patrol" : draft.attendanceProctorOnly ? "legacy" : "self";
}

export function PhysicalRoomCells({ draft, settings }: { draft: PublishDraft; settings: PrepareSettings }) {
  const { t } = useTranslation("contest");
  const set = settings.updateField;
  const requestStep = useRequestExamStep();
  const mode = attendanceMode(draft);
  return (
    <>
      <SettingCell label={t("seating.requireAssigned", "要求考生按指定座位入座")} description={t("seating.description")}
        toggle={{ checked: draft.seatingEnabled, onChange: (checked) => set("seatingEnabled", checked, true) }}>
        {draft.seatingEnabled && <TextAction label={t("seating.edit", "編輯座位表")}
          disabled={settings.saveStatus === "saving" || settings.erroredFields.includes("seatingEnabled")}
          onClick={() => requestStep("publish", "seating")} />}
      </SettingCell>
      <SettingCell label={t("patrol.setting", "考試簽到")}
        description={!draft.attendanceCheckEnabled ? undefined : mode === "legacy" ? t("patrol.legacyHint", "此考試沿用舊設定，學生須等監考人員完成簽到才能作答。改選後無法切回舊設定。")
          : mode === "patrol" ? t("patrol.hint", "學生可直接作答，監考人員巡場核對身分並代為簽到。") : t("examWorkspace.publish.attendanceHint", "學生須掃描投影畫面的 QR Code 並拍照簽到，才能開始作答。")}
        toggle={{ checked: draft.attendanceCheckEnabled, onChange: (checked) => settings.changeAttendance(checked ? "patrol" : "off") }}>
        {draft.attendanceCheckEnabled && (
          <Segments<"self" | "patrol"> label={t("rollCall.method")} current={mode === "legacy" ? undefined : mode}
            options={[
              { value: "patrol", label: t("patrol.method", "監考人員巡場") },
              { value: "self", label: t("rollCall.self", "學生自行簽到") },
            ]}
            onPick={settings.changeAttendance} />
        )}
        {draft.attendanceCheckEnabled && mode === "self" && (
          <div className={styles.photoPolicy}>
            <span>{t("settings.attendancePhotoPolicy.label")}</span>
            <Segments label={t("settings.attendancePhotoPolicy.label")} current={draft.attendancePhotoPolicy}
              options={[
                { value: "room" as const, label: t("settings.attendancePhotoPolicy.room", "後鏡頭現場") },
                { value: "room_and_selfie" as const, label: t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭") },
              ]}
              onPick={(value) => set("attendancePhotoPolicy", value, true)} />
          </div>
        )}
      </SettingCell>
    </>
  );
}

/** The room as one line per setting: the ones on with a green check at the end, the ones off faded with a red mark. */
export function VenueSummary({ draft, physical = false }: { draft: PublishDraft; physical?: boolean }) {
  const { t } = useTranslation("contest");
  const path = usePath();
  const photo = draft.attendancePhotoPolicy === "room_and_selfie"
    ? t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭") : t("settings.attendancePhotoPolicy.room", "後鏡頭現場");
  const mode = attendanceMode(draft);
  const method = mode === "patrol" ? t("patrol.method", "監考人員巡場") : mode === "legacy"
    ? t("patrol.legacy", "考前由監考人員簽到") : [t("rollCall.self", "學生自行簽到"), photo].join(" · ");
  const settings = physical ? [
    { key: "seating", label: t("seating.requireAssigned", "要求考生按指定座位入座"), on: draft.seatingEnabled },
    { key: "attendance", label: t("patrol.setting", "考試簽到"), on: draft.attendanceCheckEnabled, detail: method },
  ] : [
    { key: "antiCheat", label: t("examWorkspace.prepare.antiCheat", "防作弊監控"), on: draft.cheatDetectionEnabled },
    { key: "webcam", label: t("settings.anticheat.requireWebcam", "要求開啟 Webcam"), on: draft.cheatDetectionEnabled && draft.webcamRequired },
    { key: "rejoin", label: t("settings.allowMultipleJoins", "允許斷線重入"), on: draft.allowMultipleJoins },
  ];
  if (!physical && !draft.individualDurationMinutes) {
    settings.push({ key: "scoreboard", label: t("examWorkspace.publish.scoreboard", "考中顯示排行榜"), on: draft.scoreboardVisibleDuringContest });
  }
  return (
    <ul className={styles.toggles}>
      {settings.map((item) => (
        <li key={item.key} className={styles.toggleRow} data-off={!item.on || undefined}>
          <span>{item.on && item.detail ? item.label + "（" + item.detail + "）" : item.label}</span>
          {item.on
            ? <CheckmarkFilled size={16} role="img" aria-label={path("on", "開啟")} className={styles.toggleOn} />
            : <MisuseOutline size={16} role="img" aria-label={path("off", "關閉")} className={styles.toggleOff} />}
        </li>
      ))}
    </ul>
  );
}
