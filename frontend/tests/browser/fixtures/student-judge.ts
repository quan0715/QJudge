import { useEffect, useState } from "react";
import { useToast } from "@/shared/contexts/ToastContext";
import type { SubmissionDetailDto } from "@/infrastructure/api/dto/submission.dto";
import type { JudgeQueueValue, JudgeRun, JudgeStartPayload } from "@/features/problems/contexts/judgeQueueStore";

// Recorded stdout and warm wall times (ms) from clang++ -O2 runs of the four templates.
// The preview replays these locally. It never sends student code to a compiler or API.
const inputs = ["5 3", "-7 4", "0 12", "42 42", "125 -8", "1000 999"];
// Optional dense layout fixture, independent of the real problem and judge.
const requestedCount = Number(new URLSearchParams(location.search).get("cases"));
const gradedCount = requestedCount === 100 || requestedCount === 20 ? requestedCount : inputs.length;
// Non-zero second operands distinguish the addition template from the subtraction solution.
const nonZeroCases = new Set([10, 17, 29, 30, 31, 44, 58, 59, 73, 86, 87, 88, 89, 99]);
const recorded = {
  "+": { output: ["8", "-3", "12", "84", "117", "1999"], ms: [4, 3, 3, 4, 3, 2] },
  "-": { output: ["2", "-11", "-12", "0", "133", "1"], ms: [3, 2, 2, 2, 2, 2] },
  "*": { output: ["15", "-28", "0", "1764", "-1000", "999000"], ms: [4, 3, 3, 3, 3, 2] },
  "%": { output: ["2", "-3", "0", "0", "5", "1"], ms: [4, 4, 3, 3, 3, 3] },
};
export const showStandings = new URLSearchParams(location.search).has("standings");
export const pointsPerExercise = showStandings ? 10 : 25;
const baseExercises = [
  { title: "兩數之和", operation: "總和", operator: "+" },
  { title: "兩數之差", operation: "差", operator: "-" },
  { title: "兩數之積", operation: "乘積", operator: "*" },
  { title: "整數取餘", operation: "餘數（a 除以 b，b 不為零）", operator: "%" },
] as const;
export const exercises = showStandings
  ? Array.from({ length: 10 }, (_, i) => {
      const exercise = baseExercises[i % baseExercises.length];
      return i < 4 ? exercise : { ...exercise, title: exercise.title + " " + (1 + Math.floor(i / 4)) };
    })
  : baseExercises;
const operators = exercises.map(exercise => exercise.operator);
type Operator = typeof operators[number];
const publicCount = 3;
export function samples(index: number) {
  return inputs.slice(0, publicCount).map((input, i) => ({
    input, output: recorded[operators[index]].output[i], isSample: true, isHidden: false,
  }));
}

export function template(op: string) {
  return `#include <iostream>\nusing namespace std;\n\nint main() {\n    int a, b;\n    cin >> a >> b;\n    cout << a ${op} b << endl;\n    return 0;\n}`;
}

function customOutput(op: Operator, input: string) {
  const [a, b] = input.trim().split(/\s+/).map(Number);
  if (!Number.isInteger(a) || !Number.isInteger(b) || (op === "%" && b === 0)) return "輸入格式錯誤";
  return String({ "+": a + b, "-": a - b, "*": a * b, "%": a % b }[op]);
}

const history: SubmissionDetailDto[] = [];
export function submissionResponse(url: URL) {
  if (url.pathname === "/api/v1/submissions/") {
    const rows = history.filter(row => row.problem_id === url.searchParams.get("problem"));
    return Response.json({ results: rows, count: rows.length });
  }
  const id = url.pathname.match(/^\/api\/v1\/submissions\/(\d+)\/$/)?.[1];
  if (id) {
    const row = history.find(entry => entry.id === id);
    return Response.json(row ? { ...row, problem: { ...row.problem, difficulty: "easy" } } : null);
  }
}

function replay(problemId: string, op: Operator, startedAt: number, custom?: JudgeStartPayload["customTestCases"], code = template(op)): JudgeRun {
  const expected = recorded[operators[Number(problemId)]];
  const actual = recorded[op];
  const cases = inputs.slice(0, custom ? publicCount : inputs.length).map((input, i) => ({
    input, expectedOutput: expected.output[i], actualOutput: actual.output[i],
  }));
  if (!custom && gradedCount > inputs.length) {
    const target = operators[Number(problemId)];
    for (let i = cases.length; i < gradedCount; i++) {
      const b = target === "%" || nonZeroCases.has(i + 1) ? 3 : 0;
      const input = (i * 3 - 14) + " " + b;
      cases.push({ input, expectedOutput: customOutput(target, input), actualOutput: customOutput(op, input) });
    }
  }
  for (const row of custom ?? []) {
    cases.push({ input: row.input, expectedOutput: row.expected_output ?? "", actualOutput: customOutput(op, row.input) });
  }
  const results = cases.map(({input, expectedOutput, actualOutput}, i) => {
    const isHidden = !custom && i >= (gradedCount > inputs.length ? 10 : publicCount);
    const passed = actualOutput === expectedOutput.trim();
    return { id: String(i + 1), passed, isHidden, executionTime: actual.ms[i], memoryUsage: op === "+" ? 1344 : 1360, status: passed ? "AC" : "WA",
      ...(!isHidden && { input, expectedOutput, actualOutput }) };
  });
  const passed = results.filter(row => row.passed).length;
  const total = results.length;
  const status = passed === total ? "AC" : "WA";
  const key = String(startedAt);
  const base = { key, startedAt, problemId, contestId: "demo", status: "complete" as const };
  if (custom) return { ...base, type: "test", result: { type: "run", cases: results, total, passed, failed: total - passed } };
  history.unshift({
    id: key, problem_id: problemId, created_at: new Date(startedAt).toISOString(),
    problem: { id: problemId, title: exercises[Number(problemId)].title },
    user: { id: "preview", username: "預覽學生" },
    memory_usage: op === "+" ? 1.31 : 1.33, // Peak RSS in MiB, measured with time -l.
    language: "cpp", code, status, score: status === "AC" ? pointsPerExercise : 0,
    exec_time: Math.max(...actual.ms), total_test_cases: total,
    results: results.map((row, i) => ({
      id: row.id, status: row.status, is_hidden: row.isHidden, exec_time: actual.ms[i], memory_usage: row.memoryUsage,
      input: row.input, output: row.actualOutput, expected_output: row.expectedOutput,
    })),
  });
  return { ...base, type: "submit", result: { type: "submit", status, score: status === "AC" ? pointsPerExercise : 0, cases: results, passed, total, submissionId: key } };
}

const now = Date.now();
const initial = [replay("0", "-", now - 720000), replay("0", "+", now - 480000), replay("1", "+", now - 180000)];
const pending: JudgeRun = {
  problemId: "2", key: String(now), contestId: "demo", startedAt: now, type: "submit", status: "polling", result: null,
};
initial.push(pending);
history.unshift({
  id: pending.key, problem_id: "2", problem: { id: "2", title: exercises[2].title },
  user: { id: "preview", username: "預覽學生" }, status: "judging", language: "cpp",
  created_at: new Date(now).toISOString(), code: template("*"),
});

export function usePreviewJudge(): JudgeQueueValue {
  const { showToast } = useToast();
  const [runs, setRuns] = useState(initial);
  const [displayed, setDisplayed] = useState<JudgeQueueValue["displayed"]>({
    "2": { key: pending.key, showing: 1 },
    "0": { key: initial[1].key, showing: 1 }, "1": { key: initial[2].key, showing: 1 },
  });
  useEffect(() => {
    const timer = setTimeout(() => {
      const index = history.findIndex(row => row.id === pending.key);
      if (index >= 0) history.splice(index, 1);
      const done = replay("2", "*", now);
      setRuns(prev => prev.map(run => run.key === pending.key ? done : run));
    }, 30000);
    return () => clearTimeout(timer);
  }, []);
  const show = (id: string, key: string) => setDisplayed(prev => ({
    ...prev, [id]: { key, showing: (prev[id]?.showing ?? 0) + 1 },
  }));
  return {
    runs, displayed, show, setViewing: () => {},
    start: async (type, payload) => {
      const op = operators.find(symbol => template(symbol).replace(/\s/g, "") === payload.code.replace(/\s/g, ""));
      if (!op) {
        showToast({ kind: "info", title: "本機預覽只支援範例程式，請切換 +、-、* 或 % 運算子。" });
        return;
      }
      const { problemId, contestId } = payload;
      const startedAt = Date.now();
      const key = String(startedAt);
      setRuns(prev => [...prev, { key, problemId, contestId, startedAt, type, status: "running", result: null }]);
      show(problemId, key);
      // Mirror the creation response: a graded submission reports its total before it has case results.
      if (type === "submit") {
        await new Promise(resolve => setTimeout(resolve, 125));
        setRuns(prev => prev.map(item => item.key === key ? {
          ...item, status: "polling", result: { type: "submit", status: "Pending", total: gradedCount, passed: 0 },
        } : item));
      }
      await new Promise(resolve => setTimeout(resolve, type === "submit" ? (gradedCount > inputs.length ? 4800 : 1750) : 1200));
      const run = replay(problemId, op, startedAt, type === "test" ? payload.customTestCases : undefined, payload.code);
      setRuns(prev => prev.map(item => item.key === key ? run : item));
    },
  };
}
