import { lazy, Suspense, useCallback, useRef } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router-dom";
import type { AdminPanelProps } from "@/features/contest/modules/types";
import { useExamBeforeLeave } from "../exam/ExamWorkspaceSlots";

const WorkbenchEditScreen = lazy(
  () => import("./workbench/edit/WorkbenchEditScreen"),
);
const CodingTestEditorLayout = lazy(
  () => import("@/features/contest/components/admin/examEditor/CodingTestEditorLayout"),
);
const ContestGradingWorkbenchScreen = lazy(
  () => import("./ContestGradingWorkbenchScreen"),
);
export default function ContestWorkbenchScreen(props: AdminPanelProps & { workspaceMode: "edit" | "grade" }) {
  const location = useLocation();
  const [params] = useSearchParams();
  const beforeLeave = useRef<(() => Promise<void>) | null>(null);
  const registerBeforeLeave = useCallback((flush: (() => Promise<void>) | null) => {
    beforeLeave.current = flush;
  }, []);
  const flush = useCallback(async () => { await beforeLeave.current?.(); }, []);
  useExamBeforeLeave(flush);
  if (!props.contest) return null;
  const coding = props.contest.contestType === "coding";
  const mode = props.workspaceMode;
  if (params.get("workbench_mode") !== mode) {
    const query = new URLSearchParams(params);
    query.set("workbench_mode", mode);
    return <Navigate replace to={{ pathname: location.pathname, search: query.toString(), hash: location.hash }} />;
  }
  return (
    <Suspense fallback={null}>
      {coding ? (
        <CodingTestEditorLayout
          key={props.contestId}
          contestId={props.contestId}
          contest={props.contest}
          registerBeforeLeave={registerBeforeLeave}
        />
      ) : mode === "grade" ? (
        <ContestGradingWorkbenchScreen registerBeforeLeave={registerBeforeLeave} />
      ) : (
        <WorkbenchEditScreen key={props.contestId} registerBeforeLeave={registerBeforeLeave} />
      )}
    </Suspense>
  );
}
