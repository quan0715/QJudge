import type { GradingAnswerRow, QuestionProgress } from "../../../settings/grading/gradingTypes";
import { computeStudentDisplayTotal, isCountedQuestion } from "../../../settings/grading/scorePolicyUtils";
import { countOptions } from "../../../settings/grading/workbench/workbenchStatsModel";
import { cellKey, type AnswerGroupRow, type AnswerGroups, type DistributionRow, type ResultsCell, type ResultsData, type ResultsQuestion, type ResultsStudent } from "./resultsModel";

export interface PaperResultsInput {
  questionProgress: QuestionProgress[];
  students: { studentId: string; username: string; displayName?: string }[];
  answersByQuestion: Map<string, GradingAnswerRow[]>;
}

export interface PaperResultsLabels {
  unanswered: string;
  other: string;
  full: string;
  partial: string;
  zero: string;
  ungraded: string;
}

const CHOICE_KINDS = new Set(["single_choice", "multiple_choice", "true_false"]);

function filled(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.values(value).some(filled);
  return true;
}

function hasAnswer(row: GradingAnswerRow | undefined): row is GradingAnswerRow {
  return Boolean(row && !row.isAbsent && filled(row.answerContent));
}

function questionLabel(question: QuestionProgress): string {
  const label = question.questionLabel || String(question.questionIndex);
  return /^\d+$/.test(label) ? label.padStart(2, "0") : label;
}

/** Rows per group of the short-answer list; past this the rest fold into one row. */
const ANSWERS_PER_GROUP = 8;

function groupRows(rows: GradingAnswerRow[]): AnswerGroupRow[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    // The raw text is the key, so answers that differ only in spaces stay apart.
    const text = String(row.answerContent.text ?? "");
    if (text.trim()) counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  const ranked = [...counts.entries()]
    .sort(([a, left], [b, right]) => right - left || a.localeCompare(b))
    .map(([text, count]) => ({ text, count }));
  const rest = ranked.slice(ANSWERS_PER_GROUP);
  if (!rest.length) return ranked;
  return [
    ...ranked.slice(0, ANSWERS_PER_GROUP),
    { text: "", count: rest.reduce((sum, row) => sum + row.count, 0), otherKinds: rest.length },
  ];
}

function shortAnswerGroups(rows: GradingAnswerRow[], maxScore: number, unanswered: number): AnswerGroups {
  const graded = rows.filter((row) => row.score !== null);
  return {
    full: groupRows(graded.filter((row) => (row.score as number) >= maxScore)),
    partial: groupRows(graded.filter((row) => (row.score as number) > 0 && (row.score as number) < maxScore)),
    zero: groupRows(graded.filter((row) => (row.score as number) <= 0 && (row.score as number) < maxScore)),
    ungraded: rows.length - graded.length,
    unanswered,
  };
}

function scoreBandRows(rows: GradingAnswerRow[], maxScore: number, labels: PaperResultsLabels): DistributionRow[] {
  const graded = rows.filter((row) => row.score !== null);
  const full = graded.filter((row) => (row.score as number) >= maxScore && maxScore > 0).length;
  const zero = graded.filter((row) => row.score === 0).length;
  const ungraded = rows.length - graded.length;
  const bands: DistributionRow[] = [
    { label: labels.full, count: full },
    { label: labels.partial, count: graded.length - full - zero },
    { label: labels.zero, count: zero },
  ];
  return ungraded > 0 ? [...bands, { label: labels.ungraded, count: ungraded }] : bands;
}

/** Turns the grading rows into the results dashboard model for a paper exam. */
export function buildPaperResults(input: PaperResultsInput, labels: PaperResultsLabels): ResultsData {
  const questions = [...input.questionProgress].sort((a, b) => a.questionIndex - b.questionIndex);
  const lookup = new Map<string, GradingAnswerRow>();
  for (const [questionId, rows] of input.answersByQuestion) {
    for (const row of rows) lookup.set(cellKey(questionId, row.studentId), row);
  }

  const cells = new Map<string, ResultsCell>();
  const resultQuestions: ResultsQuestion[] = questions.map((question) => {
    const rows = input.students.map((student) => lookup.get(cellKey(question.questionId, student.studentId)));
    const answeredRows = rows.filter(hasAnswer);
    // full_marks credits everyone with the full score, as the totals do.
    const fullMarks = question.scorePolicy === "full_marks";
    input.students.forEach((student, index) => {
      cells.set(cellKey(question.questionId, student.studentId), {
        score: fullMarks ? question.maxScore : rows[index]?.score ?? null,
        max: question.maxScore,
        answered: fullMarks || hasAnswer(rows[index]),
      });
    });
    const scores = fullMarks
      ? input.students.map(() => question.maxScore)
      : rows.flatMap((row) => (row && row.score !== null ? [row.score] : []));
    const counted = isCountedQuestion(question.scorePolicy);
    const average = counted && scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
    const kind = question.questionType;
    const optionRows = input.answersByQuestion.get(question.questionId) ?? [];
    const answers = CHOICE_KINDS.has(kind)
      ? countOptions(optionRows.some(hasAnswer) ? answeredRows : optionRows).map((option) => ({
          ...option,
          count: answeredRows.length ? option.count : 0,
        }))
      : scoreBandRows(answeredRows, question.maxScore, labels);
    const unanswered = input.students.length - answeredRows.length;
    const zero = fullMarks ? 0 : answeredRows.filter((row) => row.score === 0).length;
    const shortAnswer = kind === "short_answer";
    return {
      id: question.questionId,
      label: questionLabel(question),
      kind,
      prompt: question.prompt,
      maxScore: question.maxScore,
      counted,
      answered: answeredRows.length,
      average,
      rate: average === null || question.maxScore === 0 ? null : average / question.maxScore,
      unanswered,
      zero,
      distribution: shortAnswer ? [] : [...answers, { label: labels.unanswered, count: unanswered }],
      ...(shortAnswer ? { answerGroups: shortAnswerGroups(answeredRows, question.maxScore, unanswered) } : {}),
      respondents: input.students.length,
    };
  });

  const students: ResultsStudent[] = input.students.map((student) => {
    const answered = questions.some((question) => hasAnswer(lookup.get(cellKey(question.questionId, student.studentId))));
    const total = answered
      ? computeStudentDisplayTotal(questions.map((question) => ({
          maxScore: question.maxScore,
          effectiveMaxScore: question.effectiveMaxScore,
          scorePolicy: question.scorePolicy,
          score: lookup.get(cellKey(question.questionId, student.studentId))?.score ?? null,
        })))
      : null;
    return { id: student.studentId, name: student.displayName || student.username, rank: null, total };
  });
  students.sort((a, b) => {
    if (a.total === null || b.total === null) return a.total === null ? (b.total === null ? a.name.localeCompare(b.name) : 1) : -1;
    return b.total - a.total || a.name.localeCompare(b.name);
  });

  return { questions: resultQuestions, students, cells };
}
