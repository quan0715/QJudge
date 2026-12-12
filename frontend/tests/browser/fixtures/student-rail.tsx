import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/styles/globals.scss";
import "@/shared/ui/kit/tokens.scss";
import "@/styles/fonts.css";
import i18n from "@/i18n";
import { ThemeProvider } from "@/shared/ui/theme/ThemeContext";
import { ContentLanguageProvider } from "@/shared/contexts/ContentLanguageContext";
import { ToastProvider, useToast } from "@/shared/contexts/ToastContext";
import { AuthProvider } from "@/features/auth/contexts/AuthContext";
import { SettingsDialogProvider } from "@/features/auth/contexts/SettingsDialogContext";
import ContestContext, { type ContestContextType } from "@/features/contest/contexts/ContestValueContext";
import { ContestRuntimeNavigatorContext } from "@/features/contest/contexts/contestRuntimeNavigatorStore";
import { JudgeQueueContext } from "@/features/problems/contexts/judgeQueueStore";
import { StudentExamWorkspace } from "@/features/contest/components/workspace/StudentExamWorkspace";
import { CodingAnswerCard } from "@/features/contest/components/coding/CodingAnswerCard";

// Keep this local UI fixture usable without a backend or a signed-in account.
const browserFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (new URL(url, location.href).pathname === "/api/v1/users/me") {
    return Promise.resolve(Response.json({ data: null, meta: {} }));
  }
  return browserFetch(input, init);
};

const exercises = [
  { title: "兩數之和", operation: "總和", operator: "+", output: "8" },
  { title: "兩數之差", operation: "差", operator: "-", output: "2" },
  { title: "兩數之積", operation: "乘積", operator: "*", output: "15" },
  { title: "整數取餘", operation: "餘數（a 除以 b，b 不為零）", operator: "%", output: "2" },
];
const problems = exercises.map(({ title }, i) => ({
  id: String(i), title, problemId: String(i), label: "ABCD"[i], maxScore: 25, order: i,
}));
const minutes = location.search.includes("urgent") ? 4 : 42;
const time = (offset: number) => new Date(Date.now() + offset * 60000).toISOString();
const context = {
  contest: {
    id: "demo", name: "程式設計練習", startTime: time(minutes - 60), endTime: time(minutes),
    status: "published", contestType: "coding", hasJoined: true, canParticipate: true,
    examStatus: "in_progress", permissions: {}, problems,
  },
  runtime: { refresh: async () => {} },
} as unknown as ContestContextType;

export default function Fixture() {
  const [index, select] = useState(0);
  const { showToast } = useToast();
  const item = problems[index];
  const exercise = exercises[index];
  const problem = {
    ...item, difficulty: "easy" as const, tags: [], isSolved: index === 0, timeLimit: 1000, memoryLimit: 256,
    description: "給定兩個整數 **a** 與 **b**，請計算並輸出兩數的" + exercise.operation + "。",
    inputDescription: "輸入一行，包含兩個以空格分隔的整數。",
    outputDescription: "輸出一個整數。",
    languageConfigs: [{ language: "cpp", isEnabled: true, templateCode:
      `#include <iostream>\nusing namespace std;\n\nint main() {\n    int a, b;\n    cin >> a >> b;\n    cout << a ${exercise.operator} b << endl;\n    return 0;\n}` }],
    testCases: [{ id: "1", isSample: true, input: "5 3", output: exercise.output, isHidden: false }],
  };
  return (
    <ContestRuntimeNavigatorContext.Provider value={{
      navigator: {
        items: problems.map(data => ({ kind: "coding", data })),
        coding: true, activeIndex: index, onSelect: select, answeredIds: new Set(),
        judgeStatuses: { "0": "accepted", "1": "rejected", "2": "judging" },
        judgeVerdicts: { "1": "WA" },
      },
      setNavigator: () => {},
    }}>
      <JudgeQueueContext.Provider value={{
        runs: [], displayed: {}, show: () => {}, setViewing: () => {},
        start: async type => { showToast({ kind: "info", title: item.label + (type === "test" ? " · 模擬測試" : " · 模擬繳交") }); },
      }}>
        <StudentExamWorkspace>
          <CodingAnswerCard problem={problem} problemLabel={item.label} points={item.maxScore} contestId="demo" renderSubmissions={() => null} />
        </StudentExamWorkspace>
      </JudgeQueueContext.Provider>
    </ContestRuntimeNavigatorContext.Provider>
  );
}

const root = createRoot(document.getElementById("root")!);
import.meta.hot?.dispose(() => {
  root.unmount();
  window.fetch = browserFetch;
});

void i18n.changeLanguage("zh-TW").then(() => root.render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={["/classrooms/1/contest/demo/solve"]}>
      <ThemeProvider><ContentLanguageProvider><AuthProvider><ToastProvider><SettingsDialogProvider>
        <ContestContext.Provider value={context}>
          <Routes><Route path="/classrooms/:classroomId/contest/:contestId/solve" element={<Fixture />} /></Routes>
        </ContestContext.Provider>
      </SettingsDialogProvider></ToastProvider></AuthProvider></ContentLanguageProvider></ThemeProvider>
    </MemoryRouter>
  </QueryClientProvider>,
));
