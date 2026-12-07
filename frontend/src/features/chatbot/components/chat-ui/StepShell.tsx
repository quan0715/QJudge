import { useContext, type ReactNode } from "react";
import { Accordion, AccordionItem } from "@carbon/react";
import { ChevronDown } from "@carbon/icons-react";
import { QJudgeChatPresentationContext } from "./qJudgeChatPresentationContext";
import styles from "./ChainOfThought.module.scss";

/** Whether the steps render as the docked panel's flush rows instead of Carbon accordions. */
export function useDockedSteps() {
  return Boolean(useContext(QJudgeChatPresentationContext).docked);
}

/** The list that holds steps: a Carbon accordion, or a flush hairline list in the docked panel. */
export function StepGroup({ children }: { children: ReactNode }) {
  if (useDockedSteps()) return <ul className={styles.rows}>{children}</ul>;
  return <Accordion size="sm">{children}</Accordion>;
}

/** One step: its row opens to show `children`. `meta` is secondary text at the row's end. */
export function StepShell({
  title,
  meta,
  open = false,
  children,
}: {
  title: ReactNode;
  meta?: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  if (useDockedSteps()) {
    return (
      <li className={styles.row}>
        <details open={open || undefined}>
          <summary className={styles.rowSummary}>
            {title}
            {meta !== undefined && <span className={styles.rowMeta}>{meta}</span>}
            <ChevronDown size={16} aria-hidden="true" className={styles.rowChevron} />
          </summary>
          <div className={styles.rowBody}>{children}</div>
        </details>
      </li>
    );
  }
  return <AccordionItem open={open} title={title}>{children}</AccordionItem>;
}
