import { useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { createPortal } from "react-dom";
import { SubmissionTarget } from "../workspace/examRailTarget";
import { CodingResults } from "./CodingResults";
import { EditTestCasesPanel } from "@/shared/ui/solver/result/testcases/EditTestCasesPanel";
import { TabList, useTabPanels } from "@/shared/ui/kit";
import type { useProblemSolver } from "@/features/problems/hooks/useProblemSolver";
import type { ResultMode } from "@/core/types/solver.types";
import { ProgramTerminal } from "./ProgramTerminal";
import type { useProgramTerminal } from "@/features/problems/hooks/useProgramTerminal";
import styles from "./CodingOutputPane.module.scss";

type Solver = ReturnType<typeof useProblemSolver>;

export function CodingOutputPane({ actions, solver, terminal, renderSubmissions }: {
  actions: ReactNode;
  solver: Solver;
  terminal: ReturnType<typeof useProgramTerminal>;
  renderSubmissions?: () => ReactNode;
}) {
  const { t } = useTranslation("contest");
  const label = (key: string, fallback?: string) => t("studentWorkspace.coding." + key, fallback ?? key);
  const history = useContext(SubmissionTarget);
  const inlineHistory = history === undefined && renderSubmissions;
  const { resultOpen: open, resultMode } = solver;
  const mode = resultMode === "submissions" && !inlineHistory ? "results" : resultMode;
  const { listProps, panelProps } = useTabPanels(mode);
  const output = useRef<HTMLDivElement>(null);
  const previous = useRef({ open, mode, run: solver.executionState.startedAt });
  useLayoutEffect(() => {
    const run = solver.executionState.startedAt;
    const changed = previous.current.mode !== mode || previous.current.run !== run;
    const opening = open && !previous.current.open;
    previous.current = { open, mode, run };
    const panel = output.current;
    if (open && (opening || changed) && panel && getComputedStyle(panel).getPropertyValue("--stacked").trim() === "1") {
      panel.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [open, mode, solver.executionState.startedAt]);
  const tabs: { key: ResultMode; label: string }[] = [
    { key: "testcases" as const, label: label("cases", "測資") },
    { key: "results" as const, label: label("results", "結果") },
  ];
  if (inlineHistory) tabs.push({ key: "submissions", label: label("records", "提交紀錄") });
  if (terminal.snapshot) tabs.push({ key: "terminal", label: label("terminal.title", "終端機") });
  return (
    <div ref={output} className={styles.output} data-output-folded={!open || undefined}>
      {history && renderSubmissions && createPortal(renderSubmissions(), history)}
      <div className={styles.bar}>
        <div className={styles.navigation}>
          <TabList {...listProps} size="sm" label={label("output", "執行輸出")}
            emphasis={open ? "primary" : "neutral"} tabs={tabs} onSelect={solver.setResultMode} />
        </div>
        {actions}
      </div>
      <div {...panelProps()} className={styles.body} hidden={!open}>
        {terminal.snapshot && (
          <ProgramTerminal key={terminal.snapshot.session} snapshot={terminal.snapshot}
            active={open && mode === "terminal"} send={terminal.send} />
        )}
        {mode === "terminal" ? null : mode === "submissions" ? renderSubmissions?.()
          : mode === "testcases" ? (
            <EditTestCasesPanel
              testCases={solver.testCases}
              selectedCaseId={solver.selectedCaseId}
              onSelectCase={solver.selectCase}
              onAddTestCase={solver.addTestCase}
              onDeleteTestCase={solver.deleteTestCase}
              onUpdateTestCase={solver.updateTestCase}
            />
          ) : (
            <CodingResults visible={open} key={solver.executionState.startedAt} state={solver.executionState} testCases={solver.testCases} />
          )}
      </div>
    </div>
  );
}
