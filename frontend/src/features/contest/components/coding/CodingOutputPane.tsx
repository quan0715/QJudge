import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Add, TrashCan } from "@carbon/icons-react";
import { Tabs, ToolbarSegment } from "@/shared/ui/kit";
import type { useProblemSolver } from "@/features/problems/hooks/useProblemSolver";
import type { ResultMode, TestCaseResult } from "@/core/types/solver.types";
import styles from "./CodingOutputPane.module.scss";

type Solver = ReturnType<typeof useProblemSolver>;

/** The tabs' line carries `actions` at its far end: test and submit sit beside the output they produce. */
export function CodingOutputPane({ solver, renderSubmissions, actions }: { solver: Solver; renderSubmissions: () => ReactNode; actions?: ReactNode }) {
  const { t } = useTranslation("contest");
  const label = (key: string, fallback?: string) => t("studentWorkspace.coding." + key, fallback ?? key);
  const tabs = [
    { key: "testcases" as const, label: label("cases", "測資") },
    { key: "results" as const, label: label("results", "結果") },
    { key: "submissions" as const, label: label("records", "提交紀錄") },
  ];
  return (
    <div className={styles.output}>
      <Tabs<ResultMode> size="sm" label={label("output", "執行輸出")} tabs={tabs} current={solver.resultMode} onSelect={solver.setResultMode} trail={actions}>
        <div className={styles.body}>
          {solver.resultMode === "submissions" ? renderSubmissions()
            : solver.resultMode === "testcases" ? <TestCases solver={solver} label={label} />
            : <Results solver={solver} label={label} />}
        </div>
      </Tabs>
    </div>
  );
}

type PaneProps = { solver: Solver; label: (key: string, fallback?: string) => string };

function TestCases({ solver, label }: PaneProps) {
  const selected = solver.testCases.find((tc) => tc.id === solver.selectedCaseId) ?? solver.testCases[0];
  const editable = selected?.source === "custom";
  return (
    <>
      <div className={styles.cases} role="group" aria-label={label("cases", "測資")}>
        {solver.testCases.map((tc, index) => (
          <button key={tc.id} type="button" className={styles.case} aria-pressed={tc.id === selected?.id}
            onClick={() => solver.selectCase(tc.id)}>
            {index + 1}
          </button>
        ))}
        <ToolbarSegment square aria-label={label("add", "新增測資")} title={label("add", "新增測資")}
          onClick={() => solver.addTestCase("", "")}>
          <Add />
        </ToolbarSegment>
        {editable && (
          <ToolbarSegment square aria-label={label("remove", "刪除測資")} title={label("remove", "刪除測資")}
            onClick={() => solver.deleteTestCase(selected.id)}>
            <TrashCan />
          </ToolbarSegment>
        )}
      </div>
      {selected && !selected.isHidden && (
        <div className={styles.io}>
          <label className={styles.field}>
            <span>{label("input", "輸入")}</span>
            <textarea readOnly={!editable} value={selected.input} spellCheck={false}
              onChange={(event) => solver.updateTestCase(selected.id, event.target.value, selected.output ?? "")} />
          </label>
          <label className={styles.field}>
            <span>{label("expected", "預期輸出")}</span>
            <textarea readOnly={!editable} value={selected.output ?? ""} spellCheck={false}
              onChange={(event) => solver.updateTestCase(selected.id, selected.input, event.target.value)} />
          </label>
        </div>
      )}
    </>
  );
}

const tone = (status?: string, passed?: boolean) => (status === "AC" || (status == null && passed) ? "success" : "danger");

function Results({ solver, label }: PaneProps) {
  const { t } = useTranslation("contest");
  const state = solver.executionState;
  const result = state.result;
  if (state.status === "running" || state.status === "polling") {
    return <p role="status" className={styles.muted}>{label("judging", "評測中")}</p>;
  }
  if (!result) return null;
  const summary = result.type === "submit" ? result.status : undefined;
  const cases = result.cases ?? [];
  return (
    <dl className={styles.results}>
      <dt>{label("status", "結果")}</dt>
      <dd data-tone={tone(summary, result.passed === result.total)}>
        {summary && <>{summary} · </>}{result.passed} / {result.total}
      </dd>
      {cases.map((row: TestCaseResult, index) => (
        <CaseResult key={row.id} row={row} title={t("studentWorkspace.coding.case", "第 {{index}} 筆", { index: index + 1 })} label={label} />
      ))}
    </dl>
  );
}

function CaseResult({ row, title, label }: { row: TestCaseResult; title: string; label: PaneProps["label"] }) {
  const status = row.status ?? (row.passed ? "AC" : "WA");
  return (
    <>
      <dt className={styles.caseTitle}>{title}</dt>
      <dd className={styles.caseTitle} data-tone={tone(row.status, row.passed)}>{status}</dd>
      {!row.isHidden && !row.passed && (
        <>
          {row.expectedOutput != null && <><dt>{label("expected", "預期輸出")}</dt><dd><pre>{row.expectedOutput}</pre></dd></>}
          {row.actualOutput != null && <><dt>{label("actual", "你的輸出")}</dt><dd><pre>{row.actualOutput}</pre></dd></>}
          {row.error && <><dt /><dd><pre data-tone="danger">{row.error}</pre></dd></>}
        </>
      )}
    </>
  );
}
