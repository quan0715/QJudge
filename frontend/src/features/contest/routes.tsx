import { lazy } from "react";
import { Route } from "react-router-dom";
import { RouteLoadingBoundary } from "@/shared/ui/RouteLoadingBoundary";

const RuntimeRouteWrapper = lazy(() => import("./components/layout/RuntimeRouteWrapper"));
const ContestProvider = lazy(() => import("./contexts/ContestProvider")
  .then(({ ContestProvider }) => ({ default: ContestProvider })));

const ExamPreviewLayout = lazy(() => import("@/features/app/components/workspace/ExamPreviewLayout"));
const ContestDashboardScreen = lazy(() => import("./screens/ContestDashboardScreen"));
const ContestReportScreen = lazy(() => import("./screens/ContestReportScreen"));
const ContestSolveScreen = lazy(() => import("./screens/ContestSolveScreen"));
const ExamWorkspaceScreen = lazy(() => import("./screens/exam/ExamWorkspaceScreen"));
const AttendanceProjectionScreen = lazy(() => import("./screens/admin/attendance/AttendanceProjectionScreen"));
const StudentAttendanceScanScreen = lazy(() => import("./screens/attendance/StudentAttendanceScanScreen"));
const ExamWelcomeScreen = lazy(() => import("./screens/precheck/ExamWelcomeScreen"));
const ExamReceiptScreen = lazy(() => import("./screens/precheck/ExamReceiptScreen"));
const ExamPrecheckScreen = lazy(() => import("./screens/precheck/ExamPrecheckScreen"));

// ── Classroom-scoped contest routes (/classrooms/:classroomId/contest/:contestId) ──

/**
 * Classroom Contest 主路由 children（dashboard + runtime 共用同一條 layout 軌道）。
 * App.tsx 會把這段放在 ContestWorkspaceLayout -> MainLayout 之下，讓 WorkspaceShell
 * 的 top nav / side menu 也能讀到 ContestProvider。
 */
export const classroomContestRouteChildren = (
  <>
    <Route
      index
      element={
        <RouteLoadingBoundary>
          <ContestDashboardScreen />
        </RouteLoadingBoundary>
      }
    />
    <Route
      path="report"
      element={
        <RouteLoadingBoundary>
          <ContestReportScreen />
        </RouteLoadingBoundary>
      }
    />
    <Route
      path="solve"
      element={
        <RouteLoadingBoundary>
          <RuntimeRouteWrapper>
            <RouteLoadingBoundary><ContestSolveScreen /></RouteLoadingBoundary>
          </RuntimeRouteWrapper>
        </RouteLoadingBoundary>
      }
    />
    <Route
      path="solve/:problemId"
      element={
        <RouteLoadingBoundary>
          <RuntimeRouteWrapper>
            <RouteLoadingBoundary><ContestSolveScreen /></RouteLoadingBoundary>
          </RuntimeRouteWrapper>
        </RouteLoadingBoundary>
      }
    />
  </>
);

/**
 * Classroom Contest Admin Dashboard — 獨立全頁面
 */
export const classroomContestAdminRoute = (
  <>
    <Route
      path="/classrooms/:classroomId/contest/:contestId/admin/:step?"
      element={
        <RouteLoadingBoundary>
          <ExamWorkspaceScreen />
        </RouteLoadingBoundary>
      }
    />
    <Route
      path="/classrooms/:classroomId/contest/:contestId/admin/students/:studentId?"
      element={
        <RouteLoadingBoundary>
          <ExamWorkspaceScreen section="students" />
        </RouteLoadingBoundary>
      }
    />
  </>
);

export const classroomContestAttendanceProjectionRoute = (
  <Route
    path="/classrooms/:classroomId/contest/:contestId/admin/attendance/projection"
    element={
      <RouteLoadingBoundary>
        <ContestProvider enableLiveMonitoring={false} enableRuntimePolling={false}>
          <RouteLoadingBoundary><AttendanceProjectionScreen /></RouteLoadingBoundary>
        </ContestProvider>
      </RouteLoadingBoundary>
    }
  />
);

export const classroomContestAttendanceScanRoute = (
  <Route
    path="/classrooms/:classroomId/contest/:contestId/attendance/scan"
    element={
      <RouteLoadingBoundary>
        <StudentAttendanceScanScreen />
      </RouteLoadingBoundary>
    }
  />
);

/**
 * Classroom Exam Preview — 完整學生應試流程預覽（程式提交獨立保存，不寫入正式考試狀態）
 */
export const classroomExamPreviewRoutes = (
  <Route path="/classrooms/:classroomId/contest/:contestId/exam-preview" element={<RouteLoadingBoundary><ExamPreviewLayout /></RouteLoadingBoundary>}>
    <Route index element={<RouteLoadingBoundary><ContestDashboardScreen /></RouteLoadingBoundary>} />
    <Route path="attendance/scan" element={<RouteLoadingBoundary><StudentAttendanceScanScreen /></RouteLoadingBoundary>} />
    <Route path="welcome" element={<RouteLoadingBoundary><ExamWelcomeScreen preview /></RouteLoadingBoundary>} />
    <Route path="precheck" element={<RouteLoadingBoundary><ExamPrecheckScreen preview /></RouteLoadingBoundary>} />
    <Route path="solve" element={<RouteLoadingBoundary><ContestSolveScreen /></RouteLoadingBoundary>} />
    <Route path="submitted" element={<RouteLoadingBoundary><ExamReceiptScreen preview /></RouteLoadingBoundary>} />
  </Route>
);

/**
 * Classroom Exam Precheck — 獨立全頁面
 */
export const classroomExamPrecheckRoute = (
  <Route
    path="/classrooms/:classroomId/contest/:contestId/exam-precheck"
    element={
      <RouteLoadingBoundary>
        <ContestProvider enableLiveMonitoring={false}>
          <RouteLoadingBoundary><ExamPrecheckScreen /></RouteLoadingBoundary>
        </ContestProvider>
      </RouteLoadingBoundary>
    }
  />
);

export const classroomExamWelcomeRoute = (
  <Route path="/classrooms/:classroomId/contest/:contestId/exam-welcome" element={
    <RouteLoadingBoundary>
      <ContestProvider enableLiveMonitoring={false} enableRuntimePolling={false}>
        <RouteLoadingBoundary><ExamWelcomeScreen /></RouteLoadingBoundary>
      </ContestProvider>
    </RouteLoadingBoundary>
  } />
);

// Keep the upload owner mounted after submission so pending evidence can drain.
export const classroomExamReceiptRoute = (
  <Route path="submitted" element={
    <RouteLoadingBoundary><ExamReceiptScreen /></RouteLoadingBoundary>
  } />
);
