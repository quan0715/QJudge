import type { ScoreboardData } from "@/core/entities/contest.entity";
import { cellKey, type DistributionRow, type ResultsCell, type ResultsData, type ResultsQuestion, type ResultsStudent } from "./resultsModel";

export interface CodingResultsLabels {
  pending: string;
  notSubmitted: string;
}

/** Too slow or too large is nearly there; a wrong answer, crash or compile error is not. */
const STATUS_TONE: Partial<Record<string, "warning" | "danger">> = { TLE: "warning", MLE: "warning", WA: "danger", RE: "danger", CE: "danger" };

/** Turns the scoreboard into the results dashboard model: each student's final result per problem. */
export function buildCodingResults(board: ScoreboardData, labels: CodingResultsLabels): ResultsData {
  const problems = [...board.problems].sort((a, b) => a.order - b.order);
  const cells = new Map<string, ResultsCell>();

  const questions: ResultsQuestion[] = problems.map((problem) => {
    const statuses = new Map<string, number>();
    let pending = 0;
    let missing = 0;
    let zero = 0;
    const scores: number[] = [];
    for (const row of board.rows) {
      const source = row.problems[problem.id];
      const answered = Boolean(source && (source.tries > 0 || source.pending));
      cells.set(cellKey(problem.id, row.userId), answered && source
        ? { score: source.score, max: problem.score, status: source.status ?? undefined, tries: source.tries, pending: source.pending, answered }
        : { score: null, max: problem.score, answered: false });
      if (!answered || !source) missing += 1;
      else if (source.pending || !source.status) pending += 1;
      else {
        statuses.set(source.status, (statuses.get(source.status) ?? 0) + 1);
        scores.push(source.score);
        if (source.score === 0) zero += 1;
      }
    }
    const distribution: DistributionRow[] = [...statuses.entries()]
      .sort(([a, left], [b, right]) => right - left || a.localeCompare(b))
      .map(([status, count]) => {
        if (status === "AC") return { label: status, count, correct: true };
        const tone = STATUS_TONE[status];
        return tone ? { label: status, count, tone } : { label: status, count };
      });
    if (pending) distribution.push({ label: labels.pending, count: pending, pending: true });
    if (missing && board.rows.length) distribution.push({ label: labels.notSubmitted, count: missing });
    const average = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
    return {
      id: problem.id,
      label: problem.label,
      kind: "coding",
      prompt: problem.title ?? "",
      maxScore: problem.score,
      counted: true,
      answered: board.rows.length - missing,
      average,
      rate: average === null || problem.score === 0 ? null : average / problem.score,
      unanswered: missing,
      zero,
      distribution,
    };
  });

  const sorted = [...board.rows].sort((a, b) => b.totalScore - a.totalScore || a.displayName.localeCompare(b.displayName));
  // Competition ranking: tied totals share a rank and the next rank skips ahead (1, 2, 2, 4).
  const students: ResultsStudent[] = [];
  sorted.forEach((row, index) => {
    const previous = students[index - 1];
    const tied = previous && sorted[index - 1].totalScore === row.totalScore;
    students.push({
      id: row.userId,
      name: row.displayName,
      rank: tied ? previous.rank : index + 1,
      total: row.totalScore,
      solved: row.solvedCount,
      penalty: row.penalty,
      submissions: Object.values(row.problems).reduce((sum, cell) => sum + cell.tries, 0),
    });
  });

  return { questions, students, cells };
}
