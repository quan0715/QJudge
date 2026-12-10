import { useContext } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { ContestDetail, ExamPaper } from "@/core/entities/contest.entity";
import { getExamPublishIssueItems } from "@/features/contest/domain/examPublishIssues";
import { examStepPath } from "../../../../domain/examLifecycle";
import { ExamWorkspaceSlots } from "../../ExamWorkspaceSlots";
import { PaperStep } from "./PaperStep";
import {
  buildCodingBreakdown,
  buildCodingTiles,
  buildPaperBreakdown,
  buildPaperTiles,
  buildPrepareReadiness,
  buildPrepareStage,
  buildPrepareSteps,
  issueQuestions,
  type SettingFocus,
} from "./prepareModel";
import { StageLine } from "./StageLine";
import { RulesSummary } from "./RulesSummary";
import { ScheduleSummary } from "./ScheduleSummary";
import type { PrepareSettings } from "./usePrepareSettings";
import styles from "./PrepareOverview.module.scss";

type PrepareOverviewProps = {
  contest: ContestDetail;
  /** The paper's questions once loaded; a coding exam has none. */
  paper: ExamPaper | null;
  now: number;
  settings: PrepareSettings;
};

/** The prepare overview: where the exam stands in one line, then the paper, the window and the rules, each opening its editor. */
export function PrepareOverview({ contest, paper, now, settings }: PrepareOverviewProps) {
  const navigate = useNavigate();
  const { classroomId = "" } = useParams();
  const requestStep = useContext(ExamWorkspaceSlots)?.requestStep;
  const [, setSearchParams] = useSearchParams();
  const draft = settings.draft;
  if (!draft) return null;

  const isPaper = contest.contestType === "paper_exam";
  const issues = paper ? getExamPublishIssueItems(paper.questions) : null;
  const tiles = paper ? buildPaperTiles(paper.questions, issues ?? []) : isPaper ? [] : buildCodingTiles(contest.problems ?? []);
  const breakdown = paper ? buildPaperBreakdown(paper.questions) : isPaper ? null : buildCodingBreakdown(contest.problems ?? []);
  const count = breakdown?.count ?? contest.examQuestionsCount ?? 0;
  const readiness = buildPrepareReadiness({
    contestType: contest.contestType,
    startTime: draft.startTime,
    endTime: draft.endTime,
    status: contest.status,
    questionCount: count,
    issues,
    nowMs: now,
  });
  const built = buildPrepareSteps({ questionCount: count, issueCount: issueQuestions(tiles).length, readiness, status: contest.status });
  // Until the paper loads its fixes are unknown, so the paper is not called done.
  const steps = isPaper && !paper
    ? { done: { ...built.done, paper: false }, current: "paper" as const }
    : built;
  const stage = buildPrepareStage({
    status: contest.status,
    startTime: draft.startTime,
    endTime: draft.endTime,
    questionCount: count,
    issueCount: isPaper && !paper ? 0 : issueQuestions(tiles).length,
    canPublish: readiness.canPublish,
    nowMs: now,
  });
  const openSettings = (focus?: SettingFocus) => setSearchParams((params) => {
    const next = new URLSearchParams(params);
    next.set("view", "settings");
    if (focus) next.set("focus", focus);
    else next.delete("focus");
    return next;
  });

  const compose = (questionId?: string) => {
    if (questionId && classroomId) {
      navigate(examStepPath(classroomId, contest.id, "compose") + "?edit_item=" + encodeURIComponent(questionId));
    } else if (requestStep) {
      requestStep("compose");
    } else if (classroomId) {
      navigate(examStepPath(classroomId, contest.id, "compose"));
    }
  };

  return (
    <div className={styles.page}>
      <StageLine stage={stage} />
      <PaperStep contestType={contest.contestType} count={count} totalScore={breakdown?.totalScore ?? 0} tiles={tiles}
        current={steps.current === "paper"} onCompose={compose} />
      <ScheduleSummary startTime={draft.startTime} endTime={draft.endTime} current={steps.current === "schedule"}
        endsInPast={readiness.endsInPast} onOpen={() => openSettings("schedule")} />
      <RulesSummary draft={draft} isPaper={isPaper} onOpen={openSettings} />
    </div>
  );
}
