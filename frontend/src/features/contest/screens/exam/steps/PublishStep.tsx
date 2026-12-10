import { useEffect, useState } from "react";
import type { ExamPaper } from "@/core/entities/contest.entity";
import { getExamPaper } from "@/infrastructure/api/repositories";
import type { AdminPanelProps } from "../../../modules/types";
import { PrepareHeader } from "./prepare/PrepareHeader";
import { PrepareOverview } from "./prepare/PrepareOverview";
import { usePrepareSettings } from "./prepare/usePrepareSettings";

/** The prepare phase: loads the paper, then shows the exam as blocks edited in place. */
export default function PublishStep({ contest }: AdminPanelProps) {
  // Minute precision is enough for the countdown and the unpublish cutoff.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  // One settings state for the header and the blocks.
  const settings = usePrepareSettings(contest);
  const [paperState, setPaperState] = useState<{ contestId: string; paper: ExamPaper } | null>(null);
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
      <PrepareHeader contest={contest} settings={settings} now={now} />
      <PrepareOverview contest={contest} paper={paper} now={now} settings={settings} />
    </>
  );
}
