import { useEffect, useState } from "react";
import type { ExamPaper } from "@/core/entities/contest.entity";
import { getExamPaper } from "@/infrastructure/api/repositories";
import type { AdminPanelProps } from "../../../modules/types";
import { PrepareOverview } from "./prepare/PrepareOverview";

/** The prepare phase's overview: loads the paper, then lays out the path from questions to publishing. */
export default function PublishStep({ contest }: AdminPanelProps) {
  // Minute precision is enough for the countdown and the unpublish cutoff.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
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
  return <PrepareOverview contest={contest} paper={paper} now={now} />;
}
