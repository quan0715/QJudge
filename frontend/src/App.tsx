import { BrowserRouter, Route, Routes } from "react-router-dom";
import { lazy } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { HelmetProvider } from "react-helmet-async";

import i18n from "@/i18n";
import ExamPreviewLayout from "@/features/app/components/workspace/ExamPreviewLayout";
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
import { AuthProvider } from "@/features/auth/contexts/AuthContext";
import {
  RequireAuth,
  RequireGuest,
  RequireAdmin,
  RequireClassroomManager,
  RequireTeacherOrAdmin,
  RequirePendingOnboarding,
  RequireCompletedOnboarding,
} from "@/features/auth/components/RouteGuards";
import { SettingsDialogProvider } from "@/features/auth/contexts/SettingsDialogContext";
import SettingsDialogHost from "@/features/auth/components/SettingsDialogHost";
import UserPreferencesHydrator from "@/features/auth/components/UserPreferencesHydrator";
import {
  classroomContestRouteChildren,
  classroomContestAdminRoute,
  classroomContestAttendanceProjectionRoute,
  classroomContestAttendanceScanRoute,
  classroomExamPreviewRoute,
  classroomExamPrecheckRoute,
  classroomExamWelcomeRoute,
  classroomExamReceiptRoute,
} from "@/features/contest/routes";
import ContestWorkspaceLayout from "@/features/contest/components/layout/ContestWorkspaceLayout";
import { dashboardRoute } from "@/features/dashboard/routes";
import { docsRoutes } from "@/features/docs/routes";
import { errorRoutes, fallbackRoute } from "@/features/app/routes";
import { adminRoutes } from "@/features/admin/routes";
import AppEntryScreen from "@/features/app/screens/AppEntryScreen";
import { classroomDetailRoute, classroomLandingRoute } from "@/features/classroom/routes";
import { questionBankDetailRoute, questionBankListRoute } from "@/features/question-banks/routes";

const ChatStandalonePage = lazy(() => import("@/features/chatbot/components/ChatStandalonePage"));

// Context providers
import { ApiErrorProvider, ToastProvider, ContentLanguageProvider } from "@/shared/contexts";
import { PageHeaderActionsProvider } from "@/features/app/contexts/PageHeaderActionsContext";
import { QJudgeCopilotProvider } from "@/features/chatbot/contexts/QJudgeCopilotProvider";
import { WorkspaceProvider } from "@/features/app/contexts/WorkspaceContext";
import { ThemeProvider } from "@/shared/ui/theme/ThemeContext";
import { RouteLoadingBoundary } from "@/shared/ui/RouteLoadingBoundary";
import { MarkdownImageUploadProvider } from "@/shared/ui/markdown/markdownEditor/MarkdownImageUploadContext";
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
                      <WorkspaceProvider>
                      <QJudgeCopilotProvider>
                      <PageHeaderActionsProvider>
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
                            <Route element={<MainLayout />}>
                              {dashboardRoute}
                              {classroomLandingRoute}
                              {/* Classroom Detail - inside MainLayout for shared sidebar */}
                              {classroomDetailRoute}
                            </Route>

                            {/* Classroom Contest - ContestProvider wraps MainLayout/WorkspaceShell */}
                            <Route
                              path="/classrooms/:classroomId/contest/:contestId"
                              element={<ContestWorkspaceLayout />}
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
                              <Route element={<MainLayout />}>
                                {classroomContestAdminRoute}
                              </Route>
                              {classroomContestAttendanceProjectionRoute}
                              <Route element={<ExamPreviewLayout />}>
                                {classroomExamPreviewRoute}
                              </Route>
                            </Route>
                          </Route>

                        </Route>

                        {/* Teacher/Admin Routes */}
                        <Route element={<RequireTeacherOrAdmin />}>
                          <Route element={<RequireCompletedOnboarding />}>
                            <Route element={<MainLayout />}>
                              {questionBankListRoute}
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
                      </PageHeaderActionsProvider>
                      </QJudgeCopilotProvider>
                      </WorkspaceProvider>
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
