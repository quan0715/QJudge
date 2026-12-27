import { useTranslation } from "react-i18next";
import { StatusIndicator, type StatusTone } from "@/shared/ui/kit";
import type { DecisionResult, DecisionTarget } from "../../domain/decisionResults";
import styles from "./Conversation.module.scss";

interface DecisionNoteProps {
  result: DecisionResult;
  /** Places of approved actions that could not be sent as approved. */
  leftOut: readonly number[];
  /** Question numbers of the open exam, by question. */
  labels: ReadonlyMap<string, string>;
}

/** What came of one round of decisions, by what the tools returned. A number that nobody knows is left out. */
export function DecisionNote({ result, leftOut, labels }: DecisionNoteProps) {
  const { t } = useTranslation("agent");
  const { applied, failed, running, notRun, declined } = result;

  const counted = (outcome: "running" | "notRun" | "declined" | "applied" | "failed", number: number | null) =>
    number === null
      ? t(`decision.${outcome}`)
      : t("decision.line", { outcome: t(`decision.${outcome}`), items: t("decision.count", { number }) });

  const named = (outcome: "applied" | "failed", targets: readonly DecisionTarget[]) => {
    const labelOf = ({ questionId }: DecisionTarget) => (questionId === null ? undefined : labels.get(questionId));
    const names = targets
      .map(labelOf)
      .filter((label) => label !== undefined)
      .map((label) => t("workspace.question", { label }));
    const others = targets
      .filter((target) => labelOf(target) === undefined)
      .reduce<number | null>((total, { count }) => (total === null || count === null ? null : total + count), 0);
    if (names.length === 0) return counted(outcome, others);
    if (others !== 0) names.push(others === null ? t("decision.more") : t("decision.others", { number: others }));
    return t("decision.line", { outcome: t(`decision.${outcome}`), items: names.join(t("decision.separator")) });
  };

  const lines: [StatusTone, string][] = [];
  if (applied.length > 0) lines.push(["success", named("applied", applied)]);
  if (failed.length > 0) lines.push(["danger", named("failed", failed)]);
  if (running !== 0) lines.push(["accent", counted("running", running)]);
  if (notRun !== 0) lines.push(["warning", counted("notRun", notRun)]);
  if (leftOut.length > 0) {
    const items = leftOut.map((index) => index + 1).join(t("decision.separator"));
    lines.push(["warning", t("decision.leftOut", { items })]);
  }
  if (declined !== 0) lines.push(["neutral", counted("declined", declined)]);

  return (
    <ul className={styles.note}>
      {lines.map(([tone, text]) => (
        <li key={text}>
          <StatusIndicator tone={tone}>{text}</StatusIndicator>
        </li>
      ))}
    </ul>
  );
}
