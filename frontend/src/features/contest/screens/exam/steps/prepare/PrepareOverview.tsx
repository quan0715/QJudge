import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { ContestDetail, ExamPaper } from "@/core/entities/contest.entity";
import { computeExamDurationMinutes, formatExamDuration } from "@/features/contest/domain/examPublishConfig";
import { getExamPublishIssueItems } from "@/features/contest/domain/examPublishIssues";
import { examStepPath } from "../../../../domain/examLifecycle";
import { ExamWorkspaceSlots } from "../../ExamWorkspaceSlots";
import { PrepareBlock } from "./PrepareBlock";
import { IntroEditor, IntroSummary, PaperEditor, PaperSummary, VenueEditor, VenueSummary } from "./PrepareBlocks";
import {
  PREPARE_BLOCKS,
  blockForBlocker,
  buildCodingBreakdown,
  buildCodingTiles,
  buildPaperBreakdown,
  buildPaperTiles,
  buildPrepareReadiness,
  buildPrepareStage,
  issueQuestions,
  parsePrepareBlock,
  type IssueKind,
  type PrepareBlockKey,
} from "./prepareModel";
import { ScheduleEditor } from "./ScheduleEditor";
import { ScheduleSummary } from "./ScheduleSummary";
import { StageLine } from "./StageLine";
import type { PrepareSettings } from "./usePrepareSettings";
import styles from "./PrepareOverview.module.scss";

type PrepareOverviewProps = {
  contest: ContestDetail;
  /** The paper's questions once loaded; a coding exam has none. */
  paper: ExamPaper | null;
  now: number;
  settings: PrepareSettings;
};

const noop = () => {};

/** The prepare page: where the exam stands in one line, then the exam, its paper, its window and its room as blocks, one open at a time to edit in place. */
export function PrepareOverview({ contest, paper, now, settings }: PrepareOverviewProps) {
  const { t } = useTranslation("contest");
  const navigate = useNavigate();
  const { classroomId = "" } = useParams();
  const requestStep = useContext(ExamWorkspaceSlots)?.requestStep;
  const [params, setParams] = useSearchParams();
  const draft = settings.draft;
  if (!draft) return null;

  const isPaper = contest.contestType === "paper_exam";
  const issues = paper ? getExamPublishIssueItems(paper.questions) : null;
  const tiles = paper ? buildPaperTiles(paper.questions, issues ?? []) : isPaper ? [] : buildCodingTiles(contest.problems ?? []);
  const breakdown = paper ? buildPaperBreakdown(paper.questions) : isPaper ? null : buildCodingBreakdown(contest.problems ?? []);
  const count = breakdown?.count ?? contest.examQuestionsCount ?? 0;
  const fixes = issueQuestions(tiles).length;
  const readiness = buildPrepareReadiness({
    contestType: contest.contestType,
    startTime: draft.startTime,
    endTime: draft.endTime,
    status: contest.status,
    questionCount: count,
    issues,
    nowMs: now,
  });
  const stage = buildPrepareStage({
    status: contest.status,
    startTime: draft.startTime,
    endTime: draft.endTime,
    questionCount: count,
    // Until the paper loads its fixes are unknown.
    issueCount: isPaper && !paper ? 0 : fixes,
    canPublish: readiness.canPublish,
    nowMs: now,
  });

  const active = parsePrepareBlock(params.get("block"));
  const open = (block: PrepareBlockKey | null) => setParams((current) => {
    const next = new URLSearchParams(current);
    if (block) next.set("block", block);
    else next.delete("block");
    return next;
  }, { replace: true });
  const toggle = (block: PrepareBlockKey) => () => open(active === block ? null : block);
  const nextAfter = (block: PrepareBlockKey) => {
    const following = PREPARE_BLOCKS[PREPARE_BLOCKS.indexOf(block) + 1];
    return following
      ? { label: t("examWorkspace.prepare.block.next", "下一步"), onClick: () => open(following) }
      : { label: t("examWorkspace.prepare.block.finish", "完成"), onClick: () => open(null) };
  };

  const compose = (questionId?: string) => {
    if (questionId && classroomId) {
      navigate(examStepPath(classroomId, contest.id, "compose") + "?edit_item=" + encodeURIComponent(questionId));
    } else if (requestStep) {
      requestStep("compose");
    } else if (classroomId) {
      navigate(examStepPath(classroomId, contest.id, "compose"));
    }
  };
  const issueLabel = (kind: IssueKind) =>
    kind === "missingAnswer"
      ? t("examWorkspace.prepare.issueMissingAnswer", "缺參考答案")
      : t("examWorkspace.prepare.issueDefaultContent", "預設題幹待修改");
  const minutes = computeExamDurationMinutes(draft.startTime, draft.endTime);
  const paperSummary = <PaperSummary count={count} totalScore={breakdown?.totalScore ?? 0} fixes={fixes} />;

  return (
    <div className={styles.page}>
      <StageLine stage={stage} onJump={(blocker) => open(blockForBlocker(blocker))} />
      <PrepareBlock index={1} title={t("examWorkspace.prepare.block.intro", "測驗")} active={active === "intro"}
        onToggle={toggle("intro")} next={nextAfter("intro")} summary={<IntroSummary draft={draft} />}>
        <IntroEditor draft={draft} settings={settings} />
      </PrepareBlock>
      <PrepareBlock index={2} title={isPaper ? t("examWorkspace.prepare.paperTitle", "試卷") : t("examWorkspace.prepare.problemsTitle", "題目")}
        active={active === "paper"} onToggle={toggle("paper")} next={nextAfter("paper")} summary={paperSummary}>
        {count > 0 && paperSummary}
        <PaperEditor tiles={tiles} count={count} issueLabel={issueLabel} onCompose={compose} opensQuestion={isPaper} />
      </PrepareBlock>
      <PrepareBlock index={3} title={t("examWorkspace.prepare.path.schedule", "時段")} active={active === "schedule"}
        onToggle={toggle("schedule")} next={nextAfter("schedule")}
        summary={<ScheduleSummary startTime={draft.startTime} endTime={draft.endTime} endsInPast={readiness.endsInPast} />}>
        <ScheduleEditor startInput={settings.startInput} endInput={settings.endInput} invalid={minutes !== null && minutes <= 0}
          duration={minutes !== null && minutes > 0 ? formatExamDuration(minutes, t) : undefined}
          open onOpen={noop} onChange={settings.changeSchedule}
          onWindow={(start, end) => void settings.changeWindow(start, end)}
          onQuick={(value) => void settings.applyQuickDuration(value)} />
      </PrepareBlock>
      <PrepareBlock index={4} title={t("examWorkspace.prepare.block.venue", "考場設定")} active={active === "venue"}
        onToggle={toggle("venue")} next={nextAfter("venue")} summary={<VenueSummary draft={draft} isPaper={isPaper} />}>
        <VenueEditor draft={draft} settings={settings} isPaper={isPaper} />
      </PrepareBlock>
    </div>
  );
}
