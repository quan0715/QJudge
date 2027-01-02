import { BrowserRouter, Route, Routes, useMatch } from "react-router-dom";
import { lazy, useMemo, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { HelmetProvider } from "react-helmet-async";

import i18n from "@/i18n";
import MainLayout from "@/features/app/components/MainLayout";
import ErrorBoundary from "@/features/app/components/ErrorBoundary";
import {
  guestRoutes,
  passwordRecoveryRoutes,
  oauthCallbackRoute,
  onboardingRoute,
  inviteLinkRoute,
  oauthAuthorizeRoute,
} from "@/features/auth/routes";
import AuthLayout from "@/features/auth/components/layout/AuthLayout";
import type { AgentMemory } from "@/features/agent/contexts/AgentCopilotProvider";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { AuthProvider } from "@/features/auth/contexts/AuthProvider";
import {
  RequireAuth,
  RequireGuest,
  RequireAdmin,
  RequireClassroomManager,
  RequireTeacherOrAdmin,
  RequirePendingOnboarding,
  RequireCompletedOnboarding,
} from "@/features/auth/components/RouteGuards";
import { SettingsDialogProvider } from "@/features/auth/contexts/SettingsDialogProvider";
import SettingsDialogHost from "@/features/auth/components/SettingsDialogHost";
import UserPreferencesHydrator from "@/features/auth/components/UserPreferencesHydrator";
import {
  classroomContestRouteChildren,
  classroomContestAdminRoute,
  classroomContestAttendanceProjectionRoute,
  classroomContestAttendanceScanRoute,
  classroomExamPreviewRoutes,
  classroomExamPrecheckRoute,
  classroomExamWelcomeRoute,
  classroomExamReceiptRoute,
} from "@/features/contest/routes";
import { docsRoutes } from "@/features/docs/routes";
import { errorRoutes, fallbackRoute } from "@/features/app/routes";
import { adminRoutes } from "@/features/admin/routes";
const AgentApp = lazy(() => import("@/features/agent/AgentApp"));
import AppEntryScreen from "@/features/app/screens/AppEntryScreen";
import { classroomDetailRoute, classroomLandingRoute } from "@/features/classroom/routes";
import { questionBankDetailRoute, questionBankListRoute } from "@/features/question-banks/routes";

const ContestWorkspaceLayout = lazy(() => import("@/features/contest/components/layout/ContestWorkspaceLayout"));
const ChatStandalonePage = lazy(() => import("@/features/chatbot/components/ChatStandalonePage"));

// Context providers
import { ApiErrorProvider, ToastProvider, ContentLanguageProvider } from "@/shared/contexts";
import { QJudgeCopilotProvider } from "@/features/chatbot/contexts/QJudgeCopilotProvider";
import { WorkspaceProvider } from "@/features/app/contexts/WorkspaceProvider";
import { ThemeProvider } from "@/shared/ui/theme/ThemeProvider";
import { RouteLoadingBoundary } from "@/shared/ui/RouteLoadingBoundary";
import { MarkdownImageUploadProvider } from "@/shared/ui/markdown/MarkdownImageUploadProvider";
import { uploadMarkdownImage } from "@/infrastructure/api/repositories/markdown.repository";


// Create a client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60, // 1 minute - data considered fresh
      gcTime: 1000 * 60 * 5, // 5 minutes - cache retention
      refetchOnWindowFocus: false, // Don't refetch on window focus
      retry: 1, // Retry once on failure
    },
  },
});

async function markdownImageUploader(file: File) {
  const result = await uploadMarkdownImage(file);
  return {
    url: result.url,
    markdown: result.markdown,
    contentType: result.content_type,
    size: result.size,
  };
}

/** Keeps the agent page out of the main tree, whose chat panel would open its own conversation. */
function AgentRouteSwitch({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const ownerKey = user ? String(user.id) : null;
  const memory = useMemo<AgentMemory>(() => ({ ownerKey, byTask: new Map() }), [ownerKey]);
  if (!useMatch("/agent")) return children;
  return (
    <ApiErrorProvider>
      <RouteLoadingBoundary>
        <AgentApp memory={memory} />
      </RouteLoadingBoundary>
    </ApiErrorProvider>
  );
}

function App() {
  return (
    <HelmetProvider>
      <ErrorBoundary>
        <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <ContentLanguageProvider>
              <ThemeProvider>
                <MarkdownImageUploadProvider uploadImage={markdownImageUploader}>
                  <AuthProvider>
                    <UserPreferencesHydrator />
                    <SettingsDialogProvider>
                    <BrowserRouter>
                      <AgentRouteSwitch>
                      <WorkspaceProvider>
                      <QJudgeCopilotProvider>
                      <ApiErrorProvider>
                      <Routes>
                        {/* Auth Routes - shared AuthLayout for login/register/callback */}
                        <Route element={<AuthLayout />}>
                          <Route element={<RequireGuest />}>
                            {guestRoutes}
                          </Route>
                          {passwordRecoveryRoutes}
                          {oauthCallbackRoute}
                          {oauthAuthorizeRoute}
                          {inviteLinkRoute}
                          <Route element={<RequireAuth />}>
                            <Route element={<RequirePendingOnboarding />}>
                              {onboardingRoute}
                            </Route>
                          </Route>
                        </Route>

                        {/* Public Documentation Routes - no login required, custom layout */}
                        {docsRoutes}

                        {/* Public Landing Page */}
                        <Route path="/" element={<AppEntryScreen />} />

                        {/* Protected Routes (Dashboard, Problems, etc.) */}
                        <Route element={<RequireAuth />}>
                          <Route element={<RequireCompletedOnboarding />}>
                            {classroomLandingRoute}
                            {classroomDetailRoute}

                            {/* Classroom Contest - ContestProvider wraps MainLayout/WorkspaceShell */}
                            <Route
                              path="/classrooms/:classroomId/contest/:contestId"
                              element={<RouteLoadingBoundary><ContestWorkspaceLayout /></RouteLoadingBoundary>}
                            >
                              <Route element={<MainLayout />}>
                                {classroomContestRouteChildren}
                              </Route>
                              {classroomExamReceiptRoute}
                            </Route>

                            {/* Classroom Exam Precheck - Classroom-scoped */}
                            {classroomExamWelcomeRoute}
                            {classroomExamPrecheckRoute}
                            {classroomContestAttendanceScanRoute}

                            {/* Classroom management follows classroom membership, not platform role. */}
                            <Route element={<RequireClassroomManager />}>
                              {classroomContestAdminRoute}
                              {classroomContestAttendanceProjectionRoute}
                              {classroomExamPreviewRoutes}
                            </Route>
                          </Route>

                        </Route>

                        {/* Teacher/Admin Routes */}
                        <Route element={<RequireTeacherOrAdmin />}>
                          <Route element={<RequireCompletedOnboarding />}>
                            {questionBankListRoute}
                            <Route element={<MainLayout />}>
                              {questionBankDetailRoute}
                              <Route
                                path="/chat"
                                element={
                                  <RouteLoadingBoundary>
                                    <ChatStandalonePage />
                                  </RouteLoadingBoundary>
                                }
                              />
                            </Route>
                          </Route>
                        </Route>

                        {/* Admin Only Routes (using /system/ to avoid conflict with Django /admin/) */}
                        <Route element={<RequireAdmin />}>
                          <Route element={<RequireCompletedOnboarding />}>{adminRoutes}</Route>
                        </Route>

                        {/* Error Pages - accessible without auth */}
                        {errorRoutes}

                        {/* Fallback - 404 for unmatched routes */}
                        {fallbackRoute}
                      </Routes>
                      </ApiErrorProvider>
                      </QJudgeCopilotProvider>
                      </WorkspaceProvider>
                      </AgentRouteSwitch>
                    </BrowserRouter>
                    <SettingsDialogHost />
                    </SettingsDialogProvider>
                  </AuthProvider>
                </MarkdownImageUploadProvider>
              </ThemeProvider>
            </ContentLanguageProvider>
          </ToastProvider>
        </QueryClientProvider>
      </I18nextProvider>
    </ErrorBoundary>
    </HelmetProvider>
  );
}

export default App;
