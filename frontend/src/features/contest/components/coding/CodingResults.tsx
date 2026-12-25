import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, Checkmark, Close, Locked } from "@popcornt/ui";
import type { TestCaseItem } from "@/core/entities/testcase.entity";
import type { TestResult } from "@/core/entities/submission.entity";
import type { ExecutionState } from "@/core/types/solver.types";
import { TextLink } from "@/shared/ui/kit";
import { useAcceptedProblem } from "./useAcceptedProblem";
import { CaseChip, CaseChips } from "@/shared/ui/testcase/CaseChip";
import { TestResultDetail } from "@/shared/ui/submission";
import { WaitingSeconds } from "@/shared/ui/solver/result/execution/TestResultHeader";
import { buildCaseResults, getHeaderInfo, type CaseResultDisplay } from "@/shared/ui/solver/result/execution/utils";
import styles from "./CodingResults.module.scss";

function tone(item: CaseResultDisplay) {
  return item.originalStatus === "info" ? "info" : item.status;
}

function detail(item: CaseResultDisplay): TestResult {
  return {
    id: item.id,
    testCaseId: item.id,
    status: item.originalStatus ?? (item.status === "passed" ? "AC" : "WA"),
    execTime: item.executionTime ?? 0,
    memoryUsage: item.memoryUsage ?? 0,
    isHidden: false,
    input: item.input,
    output: item.actualOutput,
    expectedOutput: item.expectedOutput,
    errorMessage: item.error,
  };
}

// Only animate a live run. Opening a completed run should show its full result immediately.
function useCaseReveal(pending: boolean, reported: number, total: number) {
  const shown = useRef<number | null>(null);
  const [count, setCount] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (pending) {
      shown.current = reported;
      return;
    }
    const start = shown.current;
    shown.current = null;
    if (start == null || total - start < 2 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    // Use elapsed time so a large batch or a background tab cannot queue a long replay.
    const step = Math.min(105, 1600 / (total - start));
    const began = performance.now();
    let timer: number;
    const advance = () => {
      const elapsed = performance.now() - began;
      const next = start + 1 + Math.floor(elapsed / step);
      if (next >= total) {
        setCount(null);
        return;
      }
      setCount(next);
      timer = window.setTimeout(advance, Math.ceil((next - start) * step - elapsed));
    };
    advance();
    return () => window.clearTimeout(timer);
  }, [pending, reported, total]);
  return count;
}

export function CodingResults({ state, testCases, visible = true }: { state: ExecutionState; testCases: TestCaseItem[]; visible?: boolean }) {
  const { t } = useTranslation();
  const [selected, select] = useState<number>();
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = list.current;
    if (selected == null || !row) return;
    // Keep the selected chip in view and reveal its detail without moving the editor.
    const panel = row.closest('[role="tabpanel"]');
    if (panel && panel.scrollHeight > panel.clientHeight) {
      const top = panel.scrollTop + row.getBoundingClientRect().top - panel.getBoundingClientRect().top - 12;
      panel.scrollTo?.({ top });
    }
  }, [selected]);
  const { result, type, status } = state;
  const pending = status === "running" || status === "polling";

  const header = getHeaderInfo(state, t);
  // Before the server acknowledges a submission we only know the public samples.
  // Never use the practice set (which can include custom inputs) as the graded total.
  const cases = buildCaseResults(pending, type, result, type === "test" ? testCases : []);
  const reported = pending ? cases.reduce((last, item, i) => item.status === "pending" ? last : i + 1, 0) : 0;
  const message = state.error || result?.error;
  const fullBatch = cases.length > 0 && cases.length === result?.total;
  const total = status === "complete" && !message && fullBatch ? cases.length : 0;
  const revealed = useCaseReveal(pending, reported, total);
  const accepted = useAcceptedProblem(state, visible, pending);
  if (status === "idle") return <p className={styles.empty}>{t("solver.emptyResults", "尚無測試結果")}</p>;

  const caseTone = (item: CaseResultDisplay, index: number) =>
    revealed != null && index >= revealed ? "pending" : tone(item);
  const current = selected == null ? undefined : cases[selected];
  const hidden = t("contest:studentWorkspace.coding.hiddenTitle", "隱藏測資");
  const kind = type !== "submit" ? t("solver.testKind", "測試 · 不計分")
    : t("solver.submissionKind", "正式提交 · 計入成績");
  const showTrack = pending || fullBatch;
  const phase = pending && state.queued ? header.title : type === "submit"
    ? t("solver.judging", "判題中")
    : t("contest:studentWorkspace.coding.testInProgress", "測試中");
  const score = result?.type === "submit" && result.score != null
    ? t("solver.score", "得分 {{score}}", { score: result.score }) : null;
  const tally = result && header.verdict === "AC"
    ? [result.passed + " / " + result.total, score].filter(Boolean).join(" · ")
    : header.subtitle;
  return (
    <section className={styles.results} data-tone={pending || revealed != null ? "gray" : header.type} data-pending={pending || undefined}
      data-first-ac={revealed == null && accepted?.first ? true : undefined}>
      <div className={styles.summary}>
        {pending || revealed != null ? (
          <div className={styles.heading} role="status">
            <h3>{phase}</h3>
            {revealed != null ? (
              <span aria-hidden="true">{revealed} / {cases.length}</span>
            ) : state.startedAt != null && (
              <span><WaitingSeconds startedAt={state.startedAt} /></span>
            )}
            <span className={styles.kind}>{kind}</span>
          </div>
        ) : (
          <div className={styles.heading} role="status">
            <h3>
              {header.verdict && <strong>{header.verdict}</strong>}
              {header.title}
            </h3>
            {!state.error && <span>{tally}</span>}
            <span className={styles.kind}>{kind}</span>
            {accepted?.next && (
              <TextLink className={styles.next} onClick={accepted.next.select} icon={<ArrowRight aria-hidden="true" />}>
                {t("contest:studentWorkspace.coding.nextUnsolved", { label: accepted.next.label })}
              </TextLink>
            )}
            {accepted?.allPassed && <span className={styles.done}>{t("contest:studentWorkspace.coding.allAccepted")}</span>}
          </div>
        )}
        {showTrack && (
          <div className={styles.track} aria-hidden="true">
            {cases.map((item, index) =>
              <span key={index} data-case-state={caseTone(item, index)} />)}
          </div>
        )}
        {message && <pre className={styles.error}>{message}</pre>}
        {cases.length > 0 && (
          <CaseChips ref={list} className={styles.cases} role="group" aria-label={t("solver.tabs.testcases", "測資")}>
            {cases.map((item, index) => {
              const color = caseTone(item, index);
              const waiting = color === "pending";
              const locked = item.isHidden;
              const verdict = waiting ? (pending ? header.title : undefined) : item.originalStatus;
              const Icon = locked ? Locked : item.status === "failed" ? Close : Checkmark;
              return (
                <CaseChip key={index} number={index + 1} data-case-state={color}
                  icon={!waiting && (locked || color !== "info") && <Icon size={14} />}
                  disabled={pending || locked || waiting}
                  aria-pressed={index === selected}
                  aria-label={["#" + (index + 1), verdict, locked && hidden].filter(Boolean).join(" ")}
                  title={locked ? hidden : verdict}
                  onClick={() => select(index)}
                />
              );
            })}
          </CaseChips>
        )}
      </div>
      {!pending && current && !current.isHidden && selected != null && (
        <TestResultDetail key={current.id} result={detail(current)} index={selected + 1} variant="inline" diffFirst className={styles.detail} />
      )}
    </section>
  );
}
