import { useContext, useId, useState, type ReactNode } from "react";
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

/**
 * One step: its row opens to show `children`. `meta` is secondary text at the row's end.
 * `open` is only where the row starts; after that the reader decides, so the row keeps its
 * state while the step runs and when it finishes.
 */
export function StepShell({
  stepId,
  title,
  meta,
  open = false,
  children,
}: {
  /** The tool call id; with it the reader's choice outlives a remount of the reply. */
  stepId?: string;
  title: ReactNode;
  meta?: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  const { docked, stepDisclosure } = useContext(QJudgeChatPresentationContext);
  const [expanded, setExpanded] = useState(
    () => (stepId !== undefined ? stepDisclosure?.get(stepId) : undefined) ?? open,
  );
  const toggle = () => {
    const next = !expanded;
    if (stepId !== undefined) stepDisclosure?.set(stepId, next);
    setExpanded(next);
  };
  const bodyId = useId();
  if (docked) {
    return (
      <li className={styles.row}>
        <button
          type="button"
          className={styles.rowSummary}
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={toggle}
        >
          {title}
          {meta !== undefined && <span className={styles.rowMeta}>{meta}</span>}
          <ChevronDown size={16} aria-hidden="true" className={styles.rowChevron} />
        </button>
        <div id={bodyId} className={styles.rowBody} hidden={!expanded}>
          {children}
        </div>
      </li>
    );
  }
  return (
    <AccordionItem open={expanded} onHeadingClick={toggle} title={title}>
      {children}
    </AccordionItem>
  );
}
