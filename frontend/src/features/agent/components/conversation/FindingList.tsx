import { useTranslation } from "react-i18next";
import { Button, ChevronRight } from "@/shared/ui/kit";
import type { OpenFinding, QuestionField } from "../../domain/findings";
import { useFindingText } from "../../hooks/useFindingText";
import styles from "./Conversation.module.scss";

interface FindingListProps {
  findings: readonly OpenFinding[];
  /** Question numbers as printed on the paper, by question. */
  labels: ReadonlyMap<string, string>;
  onSelect(questionId: string, field: QuestionField): void;
  /** The question is not on screen beside the list. */
  leadsAway: boolean;
}

export function FindingList({ findings, labels, onSelect, leadsAway }: FindingListProps) {
  const { t } = useTranslation("agent");
  const textOf = useFindingText();
  if (findings.length === 0) return null;
  return (
    <ul className={styles.findings} data-leads-away={leadsAway || undefined} aria-label={t("workspace.findings")}>
      {findings.map((finding, index) => (
        <li key={index}>
          <Button kind="ghost" onClick={() => onSelect(finding.questionId, finding.field)}>
            <span>{t("workspace.question", { label: labels.get(finding.questionId) })}</span>
            <span>{textOf(finding)}</span>
            {leadsAway && <ChevronRight size={16} aria-hidden="true" />}
          </Button>
        </li>
      ))}
    </ul>
  );
}
