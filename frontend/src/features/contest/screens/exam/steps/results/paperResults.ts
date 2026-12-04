import type { GradingAnswerRow, QuestionProgress } from "../../../settings/grading/gradingTypes";
import { computeStudentDisplayTotal, isCountedQuestion } from "../../../settings/grading/scorePolicyUtils";
import { countOptions } from "../../../settings/grading/workbench/workbenchStatsModel";
import { cellKey, type DistributionRow, type ResultsCell, type ResultsData, type ResultsQuestion, type ResultsStudent } from "./resultsModel";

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
const TOP_ANSWERS = 5;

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

function shortAnswerRows(rows: GradingAnswerRow[], maxScore: number, other: string): DistributionRow[] {
  const groups = new Map<string, GradingAnswerRow[]>();
  for (const row of rows) {
    const text = String(row.answerContent.text ?? "").trim();
    groups.set(text, [...(groups.get(text) ?? []), row]);
  }
  const ranked = [...groups.entries()].sort(([a, left], [b, right]) => right.length - left.length || a.localeCompare(b));
  const top = ranked.slice(0, TOP_ANSWERS).map(([label, group]) => ({
    label,
    count: group.length,
    correct: maxScore > 0 && group.every((row) => row.score === maxScore),
  }));
  const rest = ranked.slice(TOP_ANSWERS).reduce((sum, [, group]) => sum + group.length, 0);
  return rest > 0 ? [...top, { label: other, count: rest }] : top;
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
      : kind === "short_answer"
        ? shortAnswerRows(answeredRows, question.maxScore, labels.other)
        : scoreBandRows(answeredRows, question.maxScore, labels);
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
      distribution: [...answers, { label: labels.unanswered, count: input.students.length - answeredRows.length }],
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
