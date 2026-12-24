import { PlayFilledAlt, StopFilled, TaskComplete, Tools } from "@/shared/ui/kit/StudentIcons";
import { useTranslation } from "react-i18next";
import { InProgress } from "@popcornt/ui";
import { Button, Tooltip } from "@/shared/ui/kit";
import styles from "./CodingOutputPane.module.scss";

type Props = {
  problemLabel: string;
  title: string;
  active?: boolean;
  testing?: boolean;
  judging?: boolean;
  runDisabled?: boolean;
  submitDisabled?: boolean;
  testDisabled?: boolean;
  run: () => void;
  submit: () => void;
  test: () => void;
};

export function CodingActions(props: Props) {
  const { problemLabel: label, active } = props;
  const { t } = useTranslation("contest");
  const grading = t("studentWorkspace.coding.grading", "正式提交");
  const TestIcon = props.testing ? InProgress : TaskComplete;
  const SubmitIcon = props.judging ? InProgress : PlayFilledAlt;
  const RunIcon = active ? StopFilled : Tools;
  const runLabel = active ? t("studentWorkspace.coding.terminal.stop", "停止") : t("studentWorkspace.coding.terminal.run", "執行");
  return (
    <div className={styles.actions} role="group" aria-label={label + " " + props.title}>
      <Tooltip side="top" delayDuration={150} label={active ? runLabel : t("studentWorkspace.coding.runHint")}>
        <Button size="sm" kind="ghost" className={active ? styles.stop : undefined}
          onClick={props.run} disabled={props.runDisabled}>
          <RunIcon size={16} aria-hidden="true" />
          {runLabel}
        </Button>
      </Tooltip>
      <Tooltip side="top" delayDuration={150} label={t("studentWorkspace.coding.testProblem", { label })}>
        <Button size="sm" kind="ghost" aria-busy={props.testing} onClick={props.test} disabled={props.testDisabled}>
          <TestIcon size={16} aria-hidden="true" />
          {props.testing ? t("studentWorkspace.coding.testing", "測試繳交") : t("studentWorkspace.coding.test", "測試")}
        </Button>
      </Tooltip>
      <Tooltip side="top" delayDuration={150} label={t("studentWorkspace.coding.submitProblem", { label })}>
        <Button size="sm" kind="primary" data-accent="true" aria-busy={props.judging} onClick={props.submit} disabled={props.submitDisabled}>
          <SubmitIcon size={16} aria-hidden="true" />
          {props.judging ? grading : t("studentWorkspace.coding.submit", "提交")}
        </Button>
      </Tooltip>
    </div>
  );
}
