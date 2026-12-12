import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Chemistry, PlayFilled, SendAlt, StopFilled } from "@carbon/icons-react";
import { AppShellRailButton, ToolbarSegment } from "@/shared/ui/kit";
import { ExamRailActions } from "../workspace/ExamRailActions";
import styles from "./CodingAnswerCard.module.scss";

type Props = {
  rail: HTMLElement | null;
  problemLabel: string;
  title: string;
  testOnly?: boolean;
  active?: boolean;
  runDisabled?: boolean;
  submitDisabled?: boolean;
  testDisabled?: boolean;
  run: () => void;
  submit: () => void;
  test: () => void;
};

export function CodingActions(props: Props) {
  const { rail, problemLabel: label, title, active, testOnly } = props;
  const { t } = useTranslation("contest");
  const submit = {
    label: t("studentWorkspace.coding.submit", "繳交"),
    tooltip: t("studentWorkspace.coding.submitProblem", "繳交 {{label}} 題", { label }),
    onClick: props.submit, disabled: props.submitDisabled, Icon: SendAlt, primary: true,
  };
  const run = {
    label: t(active ? "studentWorkspace.coding.terminal.stop" : "studentWorkspace.coding.terminal.run"),
    onClick: props.run, disabled: props.runDisabled, Icon: active ? StopFilled : PlayFilled,
    className: active ? styles.stop : styles.run,
  };
  const test = {
    label: t("studentWorkspace.coding.test", "測試"),
    tooltip: t("studentWorkspace.coding.testProblem", "測試 {{label}} 題", { label }),
    onClick: props.test, disabled: props.testDisabled, Icon: Chemistry,
  };
  const actions = testOnly ? [run, test] : rail ? [submit, run, test] : [run, test, submit];
  if (rail) return createPortal(
    <ExamRailActions label={label} title={title}>
      {actions.map(({ Icon, ...action }) => (
        <AppShellRailButton key={action.label} {...action} icon={<Icon size={18} aria-hidden="true" />} />
      ))}
    </ExamRailActions>, rail,
  );
  return <>{actions.map(action => (
    <ToolbarSegment key={action.label} onClick={action.onClick} disabled={action.disabled}
      className={"className" in action ? action.className : undefined} data-accent={action === submit ? "true" : undefined}>
      <action.Icon size={16} aria-hidden="true" />{action.label}
    </ToolbarSegment>
  ))}</>;
}
