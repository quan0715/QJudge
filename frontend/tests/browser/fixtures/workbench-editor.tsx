import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import i18n from "@/i18n";
import "@/styles/globals.scss";
import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";
import "@/shared/ui/kit/tokens.scss";
import { ContentLanguageProvider, ToastProvider } from "@/shared/contexts";
import { ThemeProvider } from "@/shared/ui/theme/ThemeProvider";
import ContestContext, { type ContestContextType } from "@/features/contest/contexts/ContestValueContext";
import { ContestAdminProvider } from "@/features/contest/contexts/ContestAdminProvider";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { SettingsDialogProvider } from "@/features/auth/contexts/SettingsDialogProvider";
import { QJudgeCopilotProvider } from "@/features/chatbot/contexts/QJudgeCopilotProvider";
import { TeacherClassroomScreen } from "@/features/classroom/screens/TeacherClassroomScreen";
import ExamWorkspaceScreen from "@/features/contest/screens/exam/ExamWorkspaceScreen";
import { AppShell } from "@/shared/ui/kit";
import { ExamMobileNav, ExamTopBar } from "@/features/contest/screens/exam/ExamTopBar";
import ContestWorkbenchScreen from "@/features/contest/screens/settings/ContestWorkbenchScreen";
import { AuthProvider } from "@/features/auth/contexts/AuthProvider";
import { WorkspaceProvider } from "@/features/app/contexts/WorkspaceProvider";

const params = new URLSearchParams(location.search);
if (params.has("workspace")) {
  history.replaceState(null, "", "/classrooms/class/contest/fixtures/admin/compose?edit_item=q1");
}
const coding = params.has("coding");
const grading = params.has("grading_question");
const contest = { id: "fixtures", name: "合成考卷", status: grading ? "published" : "draft", contestType: coding ? "coding" : "paper_exam", hasExamAttempts: false,
  problems: coding ? [{ id: "binding-1", problemId: "problem-1", title: "A + B", label: "A", order: 0, maxScore: 100 }] : [],
} as ContestDetail;
const context = { contest, refreshContest: async () => {} } as ContestContextType;
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

const classroom = (
  <TeacherClassroomScreen
    classroom={{
      id: "class", name: "資料結構與演算法設計實習課程（跨系合班授課）", description: "", icon: "code",
      currentUserRole: "owner", ownerUsername: "fixture-teacher", memberCount: 0, members: [],
      contests: [], announcements: [], inviteCode: null, inviteCodeEnabled: false,
      isArchived: false, coverUrl: "", createdAt: "", updatedAt: "",
    }}
    activePanel="exams"
    nowMs={Date.now()}
    announcements={null}
    onCreate={() => { document.getElementById("fixture-action")!.textContent = "建立考試"; }}
    onRefresh={async () => {}}
    onArchive={async () => {}}
  />
);

const editor = (
  <ContestWorkbenchScreen contestId={contest.id} contest={contest} workspaceMode={grading ? "grade" : "edit"} />
);
const topBar = (
  <ExamTopBar contest={contest}
    onExport={() => { document.getElementById("fixture-action")!.textContent = "匯出"; }} />
);
const workbench = (
  <ContestAdminProvider autoLoad={grading}>
    {params.has("classroom") ? classroom : params.has("shell") ? (
      <AppShell
        sidebar={<span>考試步驟</span>}
        topBar={topBar}
        mobileDrawer={<ExamMobileNav classroomId="class" contest={contest} step="compose" view="compose"
          requestStep={() => {}} goTo={() => {}} />}
      >
        {editor}
      </AppShell>
    ) : (
      <div style={{ height: "100dvh" }}>{topBar}{editor}</div>
    )}
    <output id="fixture-action" aria-label="合成操作" style={{ position: "fixed", bottom: 0, right: 0 }} />
  </ContestAdminProvider>
);

createRoot(document.getElementById("root")!).render(
  <I18nextProvider i18n={i18n}>
    <QueryClientProvider client={client}>
      <ThemeProvider><ToastProvider><ContentLanguageProvider>
        <BrowserRouter><AuthProvider><WorkspaceProvider>
          <QJudgeCopilotProvider><SettingsDialogProvider>
            <ContestContext.Provider value={context}>
              <Routes>
                <Route path="/tests/browser/:contestId/workbench-editor.html" element={workbench} />
                <Route path="/classrooms/:classroomId/contest/:contestId/admin/:step" element={<ExamWorkspaceScreen />} />
              </Routes>
            </ContestContext.Provider>
          </SettingsDialogProvider></QJudgeCopilotProvider>
        </WorkspaceProvider></AuthProvider></BrowserRouter>
      </ContentLanguageProvider></ToastProvider></ThemeProvider>
    </QueryClientProvider>
  </I18nextProvider>,
);
