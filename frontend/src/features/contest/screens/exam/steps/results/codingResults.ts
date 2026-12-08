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
      const count = source?.submission_count ?? source?.tries ?? 0;
      const answered = count > 0 || Boolean(source?.pending);
      const status = source?.status ?? undefined;
      cells.set(cellKey(problem.id, row.userId), answered && source
        ? { score: status === "SE" ? null : source.score, max: problem.score, status, tries: count, pending: source.pending, answered }
        : { score: null, max: problem.score, answered: false });
      if (!answered || !source) missing += 1;
      else if (source.pending || !status) pending += 1;
      else {
        statuses.set(status, (statuses.get(status) ?? 0) + 1);
        if (status !== "SE") {
          scores.push(source.score);
          if (source.score === 0) zero += 1;
        }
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

  const students: ResultsStudent[] = [...board.rows]
    .sort((a, b) => a.rank - b.rank)
    .map((row) => ({
      id: row.userId,
      name: row.displayName,
      rank: row.rank,
      total: row.totalScore,
      solved: row.solvedCount,
      penalty: row.penalty,
      submissions: Object.values(row.problems).reduce(
        (sum, cell) => sum + (cell.submission_count ?? cell.tries), 0,
      ),
    }));

  return { questions, students, cells };
}
