import { useTranslation } from "react-i18next";
import type { PrepareStage } from "./prepareModel";
import styles from "./PrepareOverview.module.scss";

/** Where the exam stands as one line at the top of the overview: a draft and what it lacks, or a published exam and its clock. */
type StageLineProps = {
  stage: PrepareStage;
  /** Opens the block that holds what a draft lacks. */
  onJump(blocker: "questions" | "issues" | "schedule" | "audience"): void;
  /** What the teacher can do from here, as words on the same line: publish a draft, or take an early publish back. */
  action?: { label: string; kind: "publish" | "retract"; disabled?: boolean; onClick(): void };
};

export function StageLine({ stage, onJump, action }: StageLineProps) {
  const { t, i18n } = useTranslation("contest");
  const k = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.stage." + key, fallback, options);
  const left = (value: { days: number; hours: number; minutes: number }) => value.days > 0
    ? t("examWorkspace.prepare.path.countdownDays", "{{days}} 天 {{hours}} 時", value)
    : t("examWorkspace.prepare.path.countdownHours", "{{hours}} 時 {{minutes}} 分", value);

  const [name, detail] =
    stage.kind === "open" ? [
      t("individual.open", "開放中"),
      t("individual.entryEnds", "距截止入場 {{left}}", { left: left(stage.left) }),
    ] : stage.kind === "entryClosed" ? [
      t("individual.entryClosed", "已截止入場"),
      t("individual.lastFinish", "最晚收卷 {{time}}", {
        time: new Date(stage.finish).toLocaleString(i18n.language, { dateStyle: "short", timeStyle: "short" }),
      }),
    ] :
    stage.kind === "draft" ? [
      k("draft", "草稿"),
      stage.blocker === "audience" ? t("audience.required", "請至少選擇一位學生。")
        : stage.blocker === "questions" ? k("noQuestions", "還沒有題目")
        : stage.blocker === "issues" ? k("issues", "{{count}} 題待修正", { count: stage.count })
          : stage.blocker === "schedule" ? k("noSchedule", "還沒設定時段")
            : k("ready", "可以發布"),
    ]
      : stage.kind === "scheduled" ? [k("published", "已發布"), k("startsIn", "距開考 {{left}}", { left: left(stage.left) })]
        : stage.kind === "running" ? [k("running", "考試進行中"), k("endsIn", "還剩 {{left}}", { left: left(stage.left) })]
          : [k("ended", "考試已結束"), null];

  return (
    <div className={styles.stageRow} data-stage-row="">
    <p className={styles.stage} data-stage={stage.kind} data-blocked={stage.kind === "draft" && stage.blocker !== null || undefined}>
      <span className={styles.stageName}>{name}</span>
      {detail && (
        <span className={styles.stageDetail}>
          {stage.kind === "draft" && stage.blocker
            ? <button type="button" data-navigation="" className={styles.stageJump} onClick={() => onJump(stage.blocker!)}>{detail}</button>
            : detail}
        </span>
      )}
    </p>
    {action && (
      <button type="button" data-navigation="" className={styles.stageAction} data-kind={action.kind}
        disabled={action.disabled} onClick={action.onClick}>
        {action.label}
        {action.kind === "publish" && <span aria-hidden="true">→</span>}
      </button>
    )}
    </div>
  );
}
