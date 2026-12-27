import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { ContestDetail, ExamPaper } from "@/core/entities/contest.entity";
import { getExamPaper } from "@/infrastructure/api/repositories";
import type { AdminPanelProps } from "../../../modules/types";
import { PrepareHeader } from "./prepare/PrepareHeader";
import { PrepareOverview } from "./prepare/PrepareOverview";
import { parsePrepareTab, type PrepareTabKey } from "./prepare/prepareModel";
import { usePrepareSettings } from "./prepare/usePrepareSettings";

/** The prepare phase: loads the paper, then shows the exam as three tabs, the open one kept in the address. */
export default function PublishStep({ contest }: AdminPanelProps) {
  return <ExamPreparation contest={contest} />;
}

export function ExamPreparation({ contest, onCompose }: {
  contest?: ContestDetail | null;
  onCompose?(questionId?: string): void;
}) {
  // Short flexible exams may close entry and finish within a single minute.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), contest?.individualDurationMinutes ? 1000 : 60_000);
    return () => window.clearInterval(timer);
  }, [contest?.individualDurationMinutes]);
  // One settings state for the header and the blocks.
  const settings = usePrepareSettings(contest);
  const [paperState, setPaperState] = useState<{ contestId: string; paper: ExamPaper } | null>(null);
  const [params, setParams] = useSearchParams();
  const tab = parsePrepareTab(params.get("tab"));
  const showTab = (next: PrepareTabKey) => setParams((current) => {
    const updated = new URLSearchParams(current);
    updated.set("tab", next);
    return updated;
  }, { replace: true });
  const contestId = contest?.id ?? "";
  const isPaper = contest?.contestType === "paper_exam";

  useEffect(() => {
    let active = true;
    if (!contestId || !isPaper) return;
    getExamPaper(contestId)
      .then((next) => {
        if (active && next) setPaperState({ contestId, paper: next });
      })
      .catch(() => {
        /* Without the paper the step falls back to the exam's question count. */
      });
    return () => {
      active = false;
    };
  }, [contestId, isPaper, contest?.examQuestionsCount]);

  if (!contest) return null;
  const paper = isPaper && paperState?.contestId === contest.id ? paperState.paper : null;
  return (
    <>
      <PrepareHeader contest={contest} settings={settings} />
      <PrepareOverview onCompose={onCompose} contest={contest} paper={paper} now={now} settings={settings} tab={tab} onTab={showTab} />
    </>
  );
}
