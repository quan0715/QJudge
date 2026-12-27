import { lazy, type ReactNode } from "react";
import { Outlet, useLocation, useOutletContext } from "react-router-dom";
import { RouteLoadingBoundary } from "@/shared/ui/RouteLoadingBoundary";
import styles from "./MainLayout.module.scss";

const WorkspaceShell = lazy(() => import("@/features/chatbot/components/workspace/WorkspaceShell")
  .then(({ WorkspaceShell }) => ({ default: WorkspaceShell })));
const StudentExamWorkspace = lazy(() => import("@/features/contest/components/workspace/StudentExamWorkspace")
  .then(({ StudentExamWorkspace }) => ({ default: StudentExamWorkspace })));

const LayoutContent = ({ children }: { children?: ReactNode }) => {
  const location = useLocation();
  const outletContext = useOutletContext<unknown>();
  const content = children ?? <Outlet context={outletContext} />;
  const isChatPage = location.pathname.startsWith("/chat");

  const examRoute = /^\/classrooms\/[^/]+\/contest\/[^/]+(\/solve(?:\/[^/]+)?|\/report)?\/?$/.exec(location.pathname);
  if (examRoute) return <StudentExamWorkspace>{content}</StudentExamWorkspace>;
  const isClassroomDetail = /^\/classrooms\/[^/]+\/?$/.test(location.pathname);

  return (
    <div className={styles.root}>
      <div className={styles.body}>
        <WorkspaceShell omitAppSidebar={isClassroomDetail}>
          {isChatPage ? (
            <div style={{ flex: 1, height: "100%", overflow: "hidden", display: "flex", flexDirection: "column" }}>
              {content}
            </div>
          ) : (
            <main className={styles.content}>
              {content}
            </main>
          )}
        </WorkspaceShell>
      </div>
    </div>
  );
};

export default function MainLayout({ children }: { children?: ReactNode }) {
  return <RouteLoadingBoundary><LayoutContent>{children}</LayoutContent></RouteLoadingBoundary>;
}
