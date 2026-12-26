import { createRoot } from "react-dom/client";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/styles/globals.scss";
import "@/shared/ui/kit/tokens.scss";
import "@/styles/fonts.css";
import i18n from "@/i18n";
import { ThemeProvider } from "@/shared/ui/theme/ThemeContext";
import { ContentLanguageProvider } from "@/shared/contexts/ContentLanguageProvider";
import { ToastProvider } from "@/shared/contexts/ToastContext";
import { AuthProvider } from "@/features/auth/contexts/AuthContext";
import { SettingsDialogProvider } from "@/features/auth/contexts/SettingsDialogProvider";
import ContestContext, { type ContestContextType } from "@/features/contest/contexts/ContestValueContext";
import { ContestRuntimeNavigatorProvider } from "@/features/contest/contexts/ContestRuntimeNavigatorContext";
import { WorkspaceProvider } from "@/features/app/contexts/WorkspaceContext";
import { QJudgeCopilotProvider } from "@/features/chatbot/contexts/QJudgeCopilotProvider";
import ExamWorkspaceScreen from "@/features/contest/screens/exam/ExamWorkspaceScreen";
import AttendanceProjectionScreen from "@/features/contest/screens/admin/attendance/AttendanceProjectionScreen";
import ContestSolveScreen from "@/features/contest/screens/ContestSolveScreen";
import { exercises, showStandings, pointsPerExercise, samples, submissionResponse, template, usePreviewJudge } from "./student-judge";
import { JudgeQueueContext } from "@/features/problems/contexts/judgeQueueStore";
import { StudentExamWorkspace } from "@/features/contest/components/workspace/StudentExamWorkspace";

// Only synthetic data and timed verdicts belong in this fixture. Real drafts use exam-preview.
const problems = exercises.map(({ title }, i) => ({
  id: String(i), title, problemId: String(i), label: "ABCDEFGHJK"[i], maxScore: pointsPerExercise, order: i,
}));
const projection = new URLSearchParams(location.search).has("projection");
const teacher = !projection && new URLSearchParams(location.search).has("teacher");
const minutes = location.search.includes("urgent") ? 4 : 42;
const time = (offset: number) => new Date(Date.now() + offset * 60000).toISOString();
const context = {
  contest: {
    id: "demo", name: "程式設計練習", startTime: time(minutes - 60), endTime: time(minutes),
    status: "published", contestType: "coding", hasJoined: true, hasStarted: true, canParticipate: true,
    currentUserRole: projection ? "owner" : "participant",
    examStatus: "in_progress", permissions: {}, problems, scoreboardVisibleDuringContest: showStandings,
  },
  runtime: { refresh: async () => {} },
} as unknown as ContestContextType;

function problemDto(index: number) {
  const exercise = exercises[index];
  return {
    id: String(index), title: exercise.title, difficulty: "easy", time_limit: 1000, memory_limit: 256,
    description: "給定兩個整數 **a** 與 **b**，請計算並輸出兩數的" + exercise.operation + "。",
    input_description: "輸入一行，包含兩個以空格分隔的整數。",
    output_description: "輸出一個整數。",
    language_configs: [{ language: "cpp", is_enabled: true, template_code: template(index === 1 ? "+" : exercise.operator) }],
    test_cases: samples(index).map(({ input, output }) => ({ input, output, is_sample: true, is_hidden: false })),
  };
}

// Sample the server's aliases in the local demo without identifying real participants.
const demoAliases = [
    "志祺七七", "海豹", "阿滴", "千千", "張百寬", "木曜四超玩", "啾啾鞋", "蔡阿嘎", "阿翰", "魚乾",
    "周杰倫", "水豚", "五月天", "海獺", "蔡依林", "柴犬", "林俊傑", "企鵝", "孫燕姿", "小熊貓",
    "陳奕迅", "狐獴", "張惠妹", "樹懶", "陶喆", "河豚", "梁靜茹", "鴨嘴獸", "王力宏", "浣熊",
    "蘇打綠", "虎鯨", "田馥甄", "柯基", "告五人", "無尾熊", "盧廣仲", "雪豹", "韋禮安", "白鯨",
    "鄧紫棋", "貓頭鷹", "徐佳瑩", "羊駝", "茄子蛋", "北極熊", "蕭敬騰", "章魚", "蔡健雅", "穿山甲",
    "王心凌", "長頸鹿", "張韶涵", "狐狸", "楊丞琳", "刺蝟", "潘瑋柏", "滴妹", "林宥嘉", "袋鼠",
    "郭靜", "石虎", "戴佩妮", "角鴞", "張震嶽", "橘貓", "動力火車", "飛鼠", "伍佰", "變色龍",
    "李宗盛", "螢火蟲", "羅大佑", "雲豹", "張學友", "玄鳳鸚鵡", "劉德華", "海龜", "王菲", "鯨鯊",
    "張國榮", "白頭翁", "梅艷芳", "大嘴鳥", "鄭秀文", "樹蛙", "周華健", "天竺鼠", "張雨生", "拉布拉多",
    "鄧麗君", "梅花鹿", "蕭亞軒", "食蟻獸", "陳綺貞", "蝠魟", "宇宙人", "哈士奇", "理想混蛋", "大熊貓",
    "滅火器", "麝香豬", "八三夭", "金絲猴", "美秀集團", "黑面琵鷺", "周興哲", "台灣黑熊", "魏如萱", "海豚",
];

// Stable rows for checking both scroll axes, sticky headers and the current student.
const roster = demoAliases.map((_, i) => ({
  user_id: i + 1, username: "demo" + (i + 1), exam_status: "in_progress",
  check_in_state: i % 3 ? "confirmed" : "missing", total_score: i % 101,
  display_name: i === 10 ? "吳奕辰" : "林張陳王許黃蔡李周吳曾"[Math.floor(i / 10)] +
    ["雅婷", "子涵", "承恩", "宇翔", "品妤", "家豪", "怡君", "冠廷", "書妍", "柏翰"][i % 10],
}));

const demoSolved = (i: number) => i < 40 ? Math.max(1, problems.length - i) : 0;
function demoCell(i: number, j: number) {
  const solved = demoSolved(i);
  const maxScore = problems[j].maxScore;
  const ac = i < problems.length ? j < solved : solved > 0 && j === i % problems.length;
  const pending = !ac && (i === 10 ? j === 2 : (i + j) % 19 === 0);
  const tries = ac ? 1 : pending || (i + j) % 3 === 0 ? 0 : 1 + (i + j) % 3;
  return { status: ac ? "AC" : !tries ? null : (i + j) % 5 === 0 ? "TLE" : "WA", tries, pending,
    score: ac ? maxScore : 0, max_score: maxScore };
}

function standingsResponse(projected: boolean, managed: boolean) {
  const standings = Array.from({ length: demoAliases.length }, (_, i) => {
    const solved = demoSolved(i);
    const cells = Object.fromEntries(problems.map(({ id }, j) => [id, demoCell(i, j)]));
    const self = !projected && i === 10;
    return {
      ...(managed ? {
        user: { id: roster[i].user_id }, display_name: roster[i].display_name, time: solved * 5,
      } : {
        user: { id: self ? "preview" : "anon:" + i },
        display_name: self ? "吳奕辰" : undefined,
        anonymous_name: self ? undefined : demoAliases[i],
        avatar_seed: (i * 7 + Math.floor(i / 15)) % 15,
      }),
      rank: i + 1, solved, total_score: solved * pointsPerExercise, problems: cells,
    };
  });
  return Response.json({ problems: problems.map(p => ({ ...p, score: p.maxScore })), standings });
}

const browserFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  const path = url.pathname;
  if (showStandings && path === "/api/v1/contests/demo/standings/") {
    return Promise.resolve(standingsResponse(url.searchParams.get("view") === "projection", teacher && !url.searchParams.has("view")));
  }
  if (teacher && path === "/api/v1/contests/demo/") return Promise.resolve(Response.json({
    id: "demo", name: "程式設計練習", status: "published", contest_type: "coding", current_user_role: "owner",
    start_time: time(-18), end_time: time(42), bound_classroom_id: "1", bound_classroom_name: "程式設計",
    attendance_check_enabled: true, attendance_patrol: true,
    permissions: { can_view_all_submissions: true }, has_exam_attempts: true, participant_count: roster.length, scoreboard_visible_during_contest: false,
    problems: problems.map(p => ({ ...p, problem_id: p.problemId, max_score: p.maxScore })),
  }));
  if (teacher && path === "/api/v1/contests/demo/participants/") return Promise.resolve(Response.json(roster));
  if (teacher && path.endsWith("/report/")) {
    return Promise.resolve(new Response("Synthetic report", { headers: { "Content-Type": "application/pdf" } }));
  }
  const dashboard = path.match(/^\/api\/v1\/contests\/demo\/participants\/(\d+)\/dashboard\/$/);
  if (teacher && dashboard) {
    const i = Number(dashboard[1]) - 1;
    const solved = demoSolved(i);
    return Promise.resolve(Response.json({
      participant: roster[i], contest_type: "coding",
      overview: { solved, total_problems: problems.length, total_score: solved * pointsPerExercise,
        max_score: problems.length * pointsPerExercise, rank: i + 1, total_participants: roster.length },
      report: { problem_details: problems.map((p, j) => ({
        problem_id: p.problemId, label: p.label, title: p.title, ...demoCell(i, j),
      })) },
    }));
  }
  if (teacher && path === "/api/v1/contests/demo/exam/events/") return Promise.resolve(Response.json({ event_feed: [] }));
  const problem = path.match(/^\/api\/v1\/contests\/demo\/problems\/(\d+)\/$/);
  if (problem) return Promise.resolve(Response.json(problemDto(Number(problem[1]))));
  if (path === "/api/v1/contests/demo/announcements/") return Promise.resolve(Response.json([]));
  if (path === "/api/v1/users/me") {
    return Promise.resolve(Response.json({ data: { id: "preview", username: teacher ? "預覽教師" : "預覽學生", role: teacher ? "teacher" : "student" }, meta: {} }));
  }
  if (path === "/api/v1/users/me/preferences") {
    return Promise.resolve(Response.json({ data: { preferences: {}, profile: {} }, meta: {} }));
  }
  if (teacher && path === "/api/v1/submissions/") {
    const user = url.searchParams.get("user");
    const problem = url.searchParams.get("problem");
    const results = roster.flatMap((person, i) => {
      if (user && String(person.user_id) !== user) return [];
      return problems.flatMap((p, j) => {
        if (problem && p.problemId !== problem) return [];
        const cell = demoCell(i, j);
        if (!cell.status && !cell.pending) return [];
        return [{ id: i * problems.length + j + 1, problem_id: p.problemId, user_id: person.user_id,
          username: person.username, status: cell.pending ? "judging" : cell.status, score: cell.score,
          created_at: time(-8), language: "cpp", exec_time: 24 }];
      });
    });
    const status = url.searchParams.get("status");
    const filtered = status ? results.filter(row => row.status === status) : results;
    const size = Number(url.searchParams.get("page_size") || 20);
    const start = (Number(url.searchParams.get("page") || 1) - 1) * size;
    return Promise.resolve(Response.json({ results: filtered.slice(start, start + size), count: filtered.length }));
  }
  const detail = teacher && path.match(/^\/api\/v1\/submissions\/(\d+)\/$/);
  if (detail) {
    const index = Number(detail[1]) - 1;
    const student = Math.floor(index / problems.length);
    const person = roster[student];
    const cell = demoCell(student, index % problems.length);
    const problem = problems[index % problems.length];
    return Promise.resolve(Response.json({
      id: detail[1], contest: "demo", problem: { id: problem.problemId, title: problem.title, difficulty: "easy" },
      user_id: person.user_id, username: person.username, status: cell.pending ? "judging" : cell.status,
      score: cell.score, language: "cpp", created_at: time(-8), code: template(exercises[index % problems.length].operator),
    }));
  }
  const response = submissionResponse(url);
  if (teacher && !response && path.startsWith("/api/")) return Promise.resolve(Response.json({}));
  return response ? Promise.resolve(response) : browserFetch(input, init);
};

export default function Fixture() {
  const queue = usePreviewJudge();
  return (
    <ContestRuntimeNavigatorProvider>
      <JudgeQueueContext.Provider value={queue}>
        <StudentExamWorkspace><ContestSolveScreen /></StudentExamWorkspace>
      </JudgeQueueContext.Provider>
    </ContestRuntimeNavigatorProvider>
  );
}

const initialProblem = new URLSearchParams(location.search).get("problem") === "B" ? "1" : "0";
const root = createRoot(document.getElementById("root")!);
import.meta.hot?.dispose(() => {
  root.unmount();
  window.fetch = browserFetch;
});

void i18n.changeLanguage("zh-TW").then(() => root.render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={[teacher ? "/classrooms/1/contest/demo/admin/proctor"
      : projection ? "/classrooms/1/contest/demo/admin/attendance/projection"
      : "/classrooms/1/contest/demo/solve/" + initialProblem]}>
      <ThemeProvider><ContentLanguageProvider><AuthProvider><ToastProvider><SettingsDialogProvider>
        <ContestContext.Provider value={context}>
          <Routes>
            {teacher && <Route path="/classrooms/:classroomId/contest/:contestId/admin/:step" element={
              <WorkspaceProvider><QJudgeCopilotProvider><ExamWorkspaceScreen /></QJudgeCopilotProvider></WorkspaceProvider>
            } />}
            <Route path="/classrooms/:classroomId/contest/:contestId/admin/attendance/projection" element={<AttendanceProjectionScreen />} />
            <Route element={<Outlet context={{ onEndExam: async () => true }} />}>
              <Route path="/classrooms/:classroomId/contest/:contestId/solve/:problemId" element={<Fixture />} />
              <Route path="/classrooms/:classroomId/contest/:contestId/submitted" element={<h1>交卷成功</h1>} />
            </Route>
          </Routes>
        </ContestContext.Provider>
      </SettingsDialogProvider></ToastProvider></AuthProvider></ContentLanguageProvider></ThemeProvider>
    </MemoryRouter>
  </QueryClientProvider>,
));
