import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ResultsPanel } from "@/shared/ui/solver/result/execution/ResultsPanel";
import { EditTestCasesPanel } from "@/shared/ui/solver/result/testcases/EditTestCasesPanel";
import { Tabs } from "@/shared/ui/kit";
import type { useProblemSolver } from "@/features/problems/hooks/useProblemSolver";
import type { ResultMode } from "@/core/types/solver.types";
import { ProgramTerminal } from "./ProgramTerminal";
import type { useProgramTerminal } from "@/features/problems/hooks/useProgramTerminal";
import styles from "./CodingOutputPane.module.scss";

type Solver = ReturnType<typeof useProblemSolver>;

export function CodingOutputPane({ solver, terminal, renderSubmissions }: {
  solver: Solver;
  terminal: ReturnType<typeof useProgramTerminal>;
  renderSubmissions: () => ReactNode;
}) {
  const { t } = useTranslation("contest");
  const label = (key: string, fallback?: string) => t("studentWorkspace.coding." + key, fallback ?? key);
  const output = useRef<HTMLDivElement>(null);
  const previous = useRef({ mode: solver.resultMode, run: solver.executionState.startedAt });
  useLayoutEffect(() => {
    const mode = solver.resultMode;
    const run = solver.executionState.startedAt;
    const changed = previous.current.mode !== mode || previous.current.run !== run;
    previous.current = { mode, run };
    const panel = output.current;
    if (changed && panel && getComputedStyle(panel).getPropertyValue("--stacked").trim() === "1") {
      panel.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [solver.resultMode, solver.executionState.startedAt]);
  const tabs: { key: ResultMode; label: string }[] = [
    { key: "testcases" as const, label: label("cases", "測資") },
    { key: "results" as const, label: label("results", "結果") },
    { key: "submissions" as const, label: label("records", "提交紀錄") },
  ];
  if (terminal.snapshot) tabs.push({ key: "terminal", label: label("terminal.title", "終端機") });
  return (
    <div ref={output} className={styles.output}>
      <Tabs<ResultMode> size="sm" label={label("output", "執行輸出")} tabs={tabs} current={solver.resultMode} onSelect={solver.setResultMode}>
        <div className={styles.body}>
          {terminal.snapshot && (
            <ProgramTerminal key={terminal.snapshot.session} snapshot={terminal.snapshot}
              active={solver.resultMode === "terminal"} send={terminal.send} />
          )}
          {solver.resultMode === "terminal" ? null : solver.resultMode === "submissions" ? renderSubmissions()
            : solver.resultMode === "testcases" ? (
              <EditTestCasesPanel
                testCases={solver.testCases}
                selectedCaseId={solver.selectedCaseId}
                onSelectCase={solver.selectCase}
                onAddTestCase={solver.addTestCase}
                onDeleteTestCase={solver.deleteTestCase}
                onUpdateTestCase={solver.updateTestCase}
              />
            ) : (
              <ResultsPanel
                key={solver.executionState.startedAt}
                executionState={solver.executionState}
                testCases={solver.testCases}
                onShowSubmissions={() => solver.setResultMode("submissions")}
              />
            )}
        </div>
      </Tabs>
    </div>
  );
}
