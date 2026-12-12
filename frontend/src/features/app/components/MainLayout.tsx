import type { ReactNode } from "react";
import { Outlet, useLocation, useOutletContext } from "react-router-dom";
import { Content } from "@carbon/react";
import { WorkspaceShell } from "@/features/chatbot/components/workspace/WorkspaceShell";
import { StudentExamWorkspace } from "@/features/contest/components/workspace/StudentExamWorkspace";
import styles from "./MainLayout.module.scss";

const MainLayout = ({ children }: { children?: ReactNode }) => {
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
            <Content
              className={styles.content}
            >
              {content}
            </Content>
          )}
        </WorkspaceShell>
      </div>
    </div>
  );
};

export default MainLayout;
