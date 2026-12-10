import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { ExamPaper } from "@/core/entities/contest.entity";
import { getExamPaper } from "@/infrastructure/api/repositories";
import type { AdminPanelProps } from "../../../modules/types";
import { ExamSettingsView } from "./prepare/ExamSettingsView";
import { PrepareHeader } from "./prepare/PrepareHeader";
import { PrepareOverview } from "./prepare/PrepareOverview";
import { parseSettingFocus, type SettingFocus } from "./prepare/prepareModel";
import { usePrepareSettings } from "./prepare/usePrepareSettings";

/** The prepare phase: loads the paper, then shows the path from questions to publishing, or the exam settings beside a student preview. */
export default function PublishStep({ contest }: AdminPanelProps) {
  // Minute precision is enough for the countdown and the unpublish cutoff.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const [params, setParams] = useSearchParams();
  // One settings state for both views, so a pending save survives moving between them.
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
  const focus = parseSettingFocus(params.get("focus"));
  const changeFocus = (next: SettingFocus | null) => setParams((current) => {
    const updated = new URLSearchParams(current);
    if (next) updated.set("focus", next);
    else updated.delete("focus");
    return updated;
  }, { replace: true });
  return (
    <>
      <PrepareHeader contest={contest} settings={settings} now={now} />
      {params.get("view") === "settings"
        ? <ExamSettingsView contest={contest} paper={paper} settings={settings} focus={focus} onFocus={changeFocus} />
        : <PrepareOverview contest={contest} paper={paper} now={now} settings={settings} />}
    </>
  );
}
