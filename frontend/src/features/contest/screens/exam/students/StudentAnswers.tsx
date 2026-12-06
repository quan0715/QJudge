import { Link } from "react-router-dom";
import { Chat, CheckmarkFilled, CheckmarkOutline, CircleDash, CloseFilled, Time, type CarbonIconType } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { ParticipantCodingProblemDetail, ParticipantDashboard, ParticipantPaperQuestionDetail } from "@/core/entities/contest.entity";
import AnswerDisplay from "@/features/contest/components/exam/AnswerDisplay";
import { questionTypeLabel } from "@/features/contest/screens/settings/grading/gradingTypes";
import { formatScoreCompact } from "@/features/contest/utils/scoreFormat";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { examStepPath } from "../../../domain/examLifecycle";
import { codingStudentSearch, paperCellSearch } from "../steps/results/resultsNavigation";
import { caseItems, itemsFor, type AnswerFilter, type CaseItem, type CaseTone } from "./studentsModel";
import styles from "./StudentDrawer.module.scss";

const FILTERS: AnswerFilter[] = ["all", "lost", "ungraded"];

/** DOM id of one question in a student's answers, used by the answer grid to scroll to it. */
export const questionAnchor = (id: string) => "student-question-" + id;

type Props = {
  classroomId: string;
  contestId: string;
  studentId: string;
  dashboard: ParticipantDashboard;
  filter: AnswerFilter;
  onFilter: (filter: AnswerFilter) => void;
};

/** The student's own answers, one question after another, like a marked paper. */
export function StudentAnswers({ classroomId, contestId, studentId, dashboard, filter, onFilter }: Props) {
  const { t } = useTranslation("contest");
  const items = caseItems(dashboard);
  const byId = new Map(items.map((item) => [item.id, item]));
  const shown = new Set(itemsFor(items, filter).map((item) => item.id));
  const gradePath = examStepPath(classroomId, contestId, "grade");
  const report = dashboard.report;
  return <section className={styles.answers} aria-label={t("examWorkspace.students.answers")}>
    <header className={styles.sheetBar}>
      <h3>{t("examWorkspace.students.answers")}</h3>
      <div className={styles.sheetFilters} role="group" aria-label={t("examWorkspace.students.answerFilter")}>
        {FILTERS.map((value) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => onFilter(value)}>
            {t("examWorkspace.students.answerFilters." + value)}
          </button>
        ))}
      </div>
    </header>
    {"questionDetails" in report
      ? report.questionDetails.filter((question) => shown.has(question.questionId)).map((question) => (
        <PaperAnswer key={question.questionId} question={question} item={byId.get(question.questionId)!}
          gradeTo={gradePath + "?" + paperCellSearch(question.questionId, studentId)} />
      ))
      : report.problemDetails.filter((problem) => shown.has(problem.problemId)).map((problem) => (
        <CodingAnswer key={problem.problemId} problem={problem} item={byId.get(problem.problemId)!}
          gradeTo={gradePath + "?" + codingStudentSearch(studentId)} />
      ))}
    {shown.size === 0 && <p className={styles.sheetEmpty}>{t("examWorkspace.students.answersEmpty")}</p>}
  </section>;
}

const TONE_ICONS: Record<CaseTone, CarbonIconType> = {
  full: CheckmarkFilled, partial: CheckmarkOutline, zero: CloseFilled, pending: Time, blank: CircleDash, void: CircleDash,
};

/** How the answer turned out, as a quiet icon in its colour with accessible label. */
function Result({ tone }: { tone: CaseTone }) {
  const { t } = useTranslation("contest");
  const Icon = TONE_ICONS[tone];
  const label = t("examWorkspace.students.tones." + tone);
  return (
    <span className={styles.result} data-tone={tone} role="img" aria-label={label} title={label}>
      <Icon size={16} aria-hidden="true" />
    </span>
  );
}

function Points({ item }: { item: CaseItem }) {
  return <span className={styles.points} data-tone={item.tone}>
    {item.score === null ? "—" : formatScoreCompact(item.score)}
    <span>{" / " + formatScoreCompact(item.max)}</span>
  </span>;
}

function PaperAnswer({ question, item, gradeTo }: { question: ParticipantPaperQuestionDetail; item: CaseItem; gradeTo: string }) {
  const { t } = useTranslation("contest");
  const missed = item.tone !== "full" && item.tone !== "void";
  return <article id={questionAnchor(question.questionId)} className={styles.question} data-tone={item.tone}>
    <div className={styles.questionHead}>
      <span className={styles.questionNumber}>{`${item.label}.`}</span>
      <span>{questionTypeLabel[question.questionType] ?? question.questionType}</span>
      <Result tone={item.tone} />
      <Points item={item} />
    </div>
    <div className={styles.prompt}>
      <MarkdownRenderer enableMath enableHighlight>{question.prompt}</MarkdownRenderer>
    </div>
    <div className={styles.response}>
      {/* The key shows only where the answer missed, as a quiet reference beneath it. */}
      <AnswerDisplay questionType={question.questionType} answerContent={question.answer} options={question.options}
        correctAnswer={missed ? question.correctAnswer : undefined} showCorrectness={missed && question.correctAnswer != null}
        hideAnswerLabel />
    </div>
    {question.feedback?.trim() ? (
      <aside className={styles.feedback} role="note" aria-label={t("examWorkspace.students.feedback")}>
        <span className={styles.feedbackHead}>
          <Chat size={16} aria-hidden="true" />
          {t("examWorkspace.students.feedback")}{question.gradedByUsername ? " · " + question.gradedByUsername : ""}
        </span>
        <MarkdownRenderer enableMath enableHighlight>{question.feedback}</MarkdownRenderer>
      </aside>
    ) : null}
    <Link className={styles.gradeLink} to={gradeTo}>{t("examWorkspace.students.openGrading")}</Link>
  </article>;
}

function CodingAnswer({ problem, item, gradeTo }: { problem: ParticipantCodingProblemDetail; item: CaseItem; gradeTo: string }) {
  const { t } = useTranslation("contest");
  const best = problem.bestSubmission;
  return <article id={questionAnchor(problem.problemId)} className={styles.question} data-tone={item.tone}>
    <div className={styles.questionHead}>
      <span className={styles.questionNumber}>{problem.label}. {problem.title}</span>
      <Result tone={item.tone} />
      <Points item={item} />
    </div>
    <p className={styles.codingFacts}>
      {t("examWorkspace.students.tries", { count: problem.tries })}
      {" · "}
      {best ? [best.status, best.language].join(" · ") : t("examWorkspace.students.noSubmission")}
    </p>
    {problem.tries > 0 && <Link className={styles.gradeLink} to={gradeTo}>{t("examWorkspace.students.openSubmissions")}</Link>}
  </article>;
}
