import { lazy, Suspense, useCallback, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail, ExamQuestionType } from "@/core/entities/contest.entity";
import { Disclosure, Numeral, StatusIndicator, type StatusTone } from "@/shared/ui/kit";
import { QuestionType, useQuestionTypeLabel, type QuestionKind } from "@/shared/ui/questionType";
import { formatScoreCompact } from "@/features/contest/utils/scoreFormat";
import GradeAppealDialog from "@/features/contest/components/GradeAppealDialog";
import { useGradeAppeals } from "@/features/contest/hooks/useGradeAppeals";
import { APPEAL_STATUS, appealState } from "@/features/contest/constants/statusTones";
import PaperQuestionReportCard from "@/features/contest/components/exam/PaperQuestionReportCard";
import { buildPaperQuestionLabels } from "../../../domain/paperQuestionLabels";
import { isSubjectiveType } from "../../../screens/settings/grading/gradingTypes";
import { resolveResultTileState } from "../../studentDashboard/studentDashboardState";
import type { StudentOverviewData } from "./useStudentOverviewData";
import styles from "./StudentExamPage.module.scss";

const ContestProblemSubmissions = lazy(() => import("../../solver/submissions/ContestProblemSubmissions"));

interface QuestionRow {
  id: string;
  label: string;
  /** What the question is about: a paper question's opening line, or a coding problem's name. */
  title?: string;
  /** The question type, shown as an icon at the very front of the row. */
  type?: QuestionKind;
  status: string;
  tone: StatusTone;
  score: number | null;
  max: number;
  /** Replaces the score figure when a score policy voids it. */
  scoreText?: string;
  detail?: ReactNode;
}

const TILE_TONE = {
  full: "success",
  accepted: "success",
  partial: "warning",
  zero: "danger",
  attempted: "danger",
  unanswered: "neutral",
  answered: "neutral",
} as const;

const CARD_TONE: Record<"warm-gray" | "cool-gray" | "green" | "cyan" | "red", StatusTone> = {
  green: "success",
  red: "danger",
  cyan: "warning",
  "cool-gray": "neutral",
  "warm-gray": "neutral",
};

/** The opening line of a prompt as plain text, so a row says which question it is without the markup. */
export function promptTitle(prompt?: string | null): string | undefined {
  let inFence = false;
  for (const raw of (prompt ?? "").split("\n")) {
    if (raw.trim().startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const line = raw
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^[\s>#*\-+\d.)]+/, "")
      .replace(/[*_`$]/g, "")
      .trim();
    if (line) return line.length > 80 ? line.slice(0, 80) + "…" : line;
  }
  return undefined;
}

/**
 * Each question on its own row: what it is, how it went, and the points with a hairline filled to the share
 * earned. A paper row opens to the answer, the grader's feedback and the appeal thread; a coding row opens to
 * that problem's submissions.
 */
export function ReportQuestions({ contest, data }: { contest: ContestDetail; data: StudentOverviewData }) {
  const { t } = useTranslation("contest");
  const kindLabel = useQuestionTypeLabel();
  const paper = contest.contestType === "paper_exam";
  const { appeals, refresh: refreshAppeals } = useGradeAppeals(contest.id, paper && contest.resultsPublished);
  // Stable, because an open appeal thread reloads whenever its callbacks change.
  const onAppealsChanged = useCallback(() => void refreshAppeals(), [refreshAppeals]);
  const { paperData, markedQuestionIds, resultItems } = data;

  const tileLabel: Record<keyof typeof TILE_TONE, string> = {
    full: t("studentWorkspace.overview.questions.full", "滿分"),
    accepted: t("studentWorkspace.overview.questions.accepted", "通過"),
    partial: t("studentWorkspace.overview.questions.partial", "部分得分"),
    zero: t("studentWorkspace.overview.questions.zero", "未得分"),
    attempted: t("studentWorkspace.overview.questions.attempted", "未通過"),
    unanswered: t("studentWorkspace.overview.questions.unanswered", "未作答"),
    answered: t("studentWorkspace.overview.questions.answered", "已作答"),
  };
  const problems = new Map(contest.problems.map((problem) => [problem.id, problem]));
  const paperRows = paper ? buildPaperRows() : new Map<string, Partial<QuestionRow>>();

  const rows: QuestionRow[] = resultItems.map((item) => {
    const tile = resolveResultTileState(item);
    const problem = problems.get(item.key);
    return {
      id: item.key,
      label: item.label,
      title: problem?.title,
      type: problem ? ("coding" as const) : undefined,
      status: tileLabel[tile],
      tone: TILE_TONE[tile],
      score: item.score,
      max: item.maxScore,
      detail: problem?.problemId ? (
        <Suspense fallback={<p className={styles.empty}>{t("studentDashboard.loadingAnswers", "載入作答資料中...")}</p>}>
          <ContestProblemSubmissions contestId={contest.id} codingProblemId={problem.problemId} />
        </Suspense>
      ) : undefined,
      ...paperRows.get(item.key),
    };
  });

  function buildPaperRows() {
    const labels = buildPaperQuestionLabels(paperData.questions);
    const results = new Map((paperData.results?.answers ?? []).map((result) => [String(result.questionId), result]));
    const answers = new Map(paperData.answers.map((answer) => [String(answer.questionId), answer]));
    const map = new Map<string, Partial<QuestionRow>>();
    paperData.questions.forEach((question, index) => {
      const id = String(question.id);
      const result = results.get(id);
      const payload = result?.answer ?? answers.get(id)?.answer;
      const type = (result?.questionType ?? question.questionType) as ExamQuestionType;
      const maxScore = result?.effectiveMaxScore ?? question.score;
      const policy = question.scorePolicy;
      const earned = result?.effectiveScore;
      // What was earned decides the status: a server "correct" flag can still sit on a partly earned answer.
      const byScore =
        policy !== "excluded" && policy !== "redistribute" && earned != null && maxScore > 0
          ? earned >= maxScore
            ? { label: t("studentDashboard.answerStatus.correct", "正確"), tone: "green" as const }
            : earned > 0
              ? { label: t("studentDashboard.answerStatus.partial", "部分得分"), tone: "cyan" as const }
              : { label: t("studentDashboard.answerStatus.noScore", "未得分"), tone: "red" as const }
          : null;
      const status = markedQuestionIds.has(id)
        ? { label: t("studentDashboard.answerStatus.marked", "已標記"), tone: "warm-gray" as const, emphasis: "warning" as const }
        : !payload
          ? { label: t("studentDashboard.answerStatus.unanswered", "未作答"), tone: "warm-gray" as const }
          : byScore ??
            (result?.isCorrect === true
              ? { label: t("studentDashboard.answerStatus.correct", "正確"), tone: "green" as const }
              : result?.isCorrect === false
                ? (result?.score ?? 0) > 0
                  ? { label: t("studentDashboard.answerStatus.partial", "部分得分"), tone: "cyan" as const }
                  : { label: t("studentDashboard.answerStatus.noScore", "未得分"), tone: "red" as const }
                : {
                    label:
                      result?.score != null || result?.gradedAt
                        ? t("studentDashboard.answerStatus.graded", "已批改")
                        : t("studentDashboard.answerStatus.pendingGrading", "待批改"),
                    tone: "warm-gray" as const,
                  });
      const prompt = result?.questionPrompt ?? question.prompt;
      const label = labels.get(question.id)?.label ?? String(index + 1);
      const appeal = result ? appeals.find((item) => item.exam_answer === Number(result.id)) : undefined;
      // An open appeal is where the score stands now, so it takes the place of the score's own status.
      const open = appeal && appeal.status === "open" ? APPEAL_STATUS[appealState(appeal)] : null;
      map.set(id, {
        title: promptTitle(prompt),
        type,
        status: open ? t("gradeAppeal.markOpen", "申訴中") : status.label,
        tone: open ? open.tone : CARD_TONE[status.tone],
        score: result?.effectiveScore ?? null,
        max: maxScore,
        scoreText: policy === "redistribute" ? "— / —" : policy === "excluded" ? "— / " + formatScoreCompact(maxScore) : undefined,
        detail: (
          <>
          <PaperQuestionReportCard
            hideHeader
            questionId={id}
            index={index + 1}
            questionLabel={labels.get(question.id)?.label}
            questionType={type}
            answerFormat={question.answerFormat}
            typeLabel={kindLabel(type)}
            prompt={prompt}
            options={question.options}
            answer={payload ?? {}}
            statusLabel={status.label}
            statusTone={status.tone}
            statusEmphasis={"emphasis" in status ? status.emphasis : undefined}
            showGrading={contest.resultsPublished}
            score={result?.effectiveScore}
            maxScore={maxScore}
            gradedByUsername={result?.gradedByUsername}
            feedback={result?.feedback}
            // Students see their answer and the grading; reference answers and explanations stay with teachers.
            correctAnswer={isSubjectiveType(type) ? undefined : question.correctAnswer}
            scorePolicy={policy}
          />
          {contest.resultsPublished && result?.score != null && (
            <section className={styles.appealThread} aria-label={t("gradeAppeal.title", "成績申訴")}>
              <h3 className={styles.subTitle}>{t("gradeAppeal.title", "成績申訴")}</h3>
              <GradeAppealDialog
                inline
                showContext={false}
                contestId={contest.id}
                answerId={Number(result.id)}
                appealId={appeal?.id}
                questionPrompt={prompt}
                questionLabel={label}
                managing={false}
                onClose={data.reload}
                onChanged={onAppealsChanged}
              />
            </section>
          )}
        </>
        ),
      });
    });
    return map;
  }

  return (
    <>
      {paper && paperData.error && <p className={styles.error}>{paperData.error}</p>}
      {paper && paperData.loading && <p className={styles.empty}>{t("studentDashboard.loadingAnswers", "載入作答資料中...")}</p>}
      <ol className={styles.questionRows}>
        {rows.map((row) => (
          <QuestionRowItem key={row.id} row={row} />
        ))}
      </ol>
    </>
  );
}

function QuestionRowItem({ row }: { row: QuestionRow }) {
  const name = "第 " + row.label + " 題";
  const rate = row.score !== null && row.max > 0 ? Math.max(0, Math.min(1, row.score / row.max)) : 0;
  return (
    <li aria-label={name}>
      <Disclosure
        label={name}
        panelLabel={name + "作答詳情"}
        summary={
          <span className={styles.rowLine}>
            <span className={styles.rowHead}>
              {row.type && (
                <span className={styles.rowType}>
                  <QuestionType type={row.type} display="icon" />
                </span>
              )}
              <span className={styles.rowLabel}>{row.label}</span>
              {row.title && <span className={styles.rowTitle}>{row.title}</span>}
            </span>
            <StatusIndicator tone={row.tone}>{row.status}</StatusIndicator>
            <span className={styles.rowScore}>
              {row.scoreText ? (
                <span className={styles.rowScoreText}>{row.scoreText}</span>
              ) : (
                <Numeral
                  size="md"
                  value={row.score === null ? "—" : formatScoreCompact(row.score)}
                  suffix={"/ " + formatScoreCompact(row.max)}
                />
              )}
              <span className={styles.scoreBar} aria-hidden="true">
                <span style={{ inlineSize: rate * 100 + "%" }} />
              </span>
            </span>
          </span>
        }
      >
        {row.detail}
      </Disclosure>
    </li>
  );
}
