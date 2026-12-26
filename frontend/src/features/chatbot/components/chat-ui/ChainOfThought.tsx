import { memo, useMemo, useState } from "react";
import { InProgress } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { CopilotToolPart } from "@copilot";
import { ChainOfThoughtStep } from "./ChainOfThoughtStep";
import { formatToolName } from "./chainOfThoughtFormat";
import { SubagentStep } from "./SubagentStep";
import { StepGroup, StepShell } from "./StepShell";
import { useDockedSteps } from "./useDockedSteps";
import styles from "./ChainOfThought.module.scss";

const SUBAGENT_TOOL_NAME = "task";
/** In the docked panel, only this many latest steps show; earlier ones fold behind one row. */
const DOCKED_VISIBLE_STEPS = 3;

interface ChainOfThoughtProps {
  /** Finished top-level steps plus every sub-agent step (any state). */
  steps: readonly CopilotToolPart[];
  isProcessing: boolean;
  currentToolName?: string;
  /** The top-level step still running, if any. */
  activeStep?: CopilotToolPart;
}

function groupChildren(steps: readonly CopilotToolPart[]) {
  const children = new Map<string, CopilotToolPart[]>();
  const topLevel: CopilotToolPart[] = [];
  for (const step of steps) {
    if (step.parentToolCallId) {
      const group = children.get(step.parentToolCallId) ?? [];
      group.push(step);
      children.set(step.parentToolCallId, group);
    } else {
      topLevel.push(step);
    }
  }
  return { topLevel, children };
}

function ChainOfThoughtComponent({
  steps,
  isProcessing,
  currentToolName,
  activeStep,
}: ChainOfThoughtProps) {
  const { t } = useTranslation("chatbot");
  const { topLevel, children } = useMemo(() => groupChildren(steps), [steps]);
  const docked = useDockedSteps();
  const [expanded, setExpanded] = useState(false);
  const folded = docked && !expanded && topLevel.length > DOCKED_VISIBLE_STEPS
    ? topLevel.length - DOCKED_VISIBLE_STEPS
    : 0;
  // Fold the earlier steps so the one that just finished stays where the reader saw it run.
  const shown = folded ? topLevel.slice(folded) : topLevel;

  if (topLevel.length === 0 && !isProcessing) return null;

  return (
    <div className={styles.cot}>
      <div className={styles.label}>{t("ui.reasoningSteps")}</div>
      <StepGroup>
        {folded > 0 && (
          <li className={styles.row}>
            <button type="button" className={styles.unfold} onClick={() => setExpanded(true)}>
              {t("ui.moreSteps", "＋ {{count}} 個步驟", { count: folded })}
            </button>
          </li>
        )}
        {/* The running step sits in the same keyed list it lands in when it finishes, so a
            row the reader opened stays open. */}
        {(isProcessing && activeStep ? [...shown, activeStep] : shown).map((step) => {
          const index = step === activeStep ? topLevel.length : topLevel.indexOf(step);
          return step.toolName === SUBAGENT_TOOL_NAME ? (
            <SubagentStep
              key={step.toolCallId}
              open={step === activeStep}
              step={step}
              childSteps={children.get(step.toolCallId) ?? []}
            />
          ) : (
            <ChainOfThoughtStep key={step.toolCallId} step={step} index={index} />
          );
        })}

        {isProcessing && !activeStep && currentToolName && (
          <StepShell
            meta={docked ? `#${topLevel.length + 1}` : undefined}
            title={
              <span className={styles.stepTitle}>
                <InProgress size={16} className={styles.processing} />
                {docked ? formatToolName(currentToolName, t) : `${formatToolName(currentToolName, t)} #${topLevel.length + 1}`}
              </span>
            }
          >
            <div className={styles.processingText}>{t("ui.processing")}</div>
          </StepShell>
        )}
      </StepGroup>
    </div>
  );
}

export const ChainOfThought = memo(ChainOfThoughtComponent);
