import { lazy, Suspense, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Spinner } from "@/shared/ui/kit";
import type { Workbench } from "../../hooks/useWorkspaceLocation";
import { WorkspacePane as PaperWorkbench } from "./WorkspacePane";

const ExamWorkbench = lazy(() => import("./ExamWorkbench"));

interface Props extends ComponentProps<typeof PaperWorkbench> {
  route: Workbench;
  version: number;
  setScope(scope: { id: string; label: string }): void;
}

/** One active editor owns the save barrier and the context of the next message. */
export function WorkbenchHost({ route, version, setScope, ...paper }: Props) {
  const { t } = useTranslation("agent");
  switch (route.kind) {
    case "exam":
      return (
        <Suspense fallback={<Spinner size="lg" label={t("loading")} />}>
          <ExamWorkbench
            key={JSON.stringify([route.contestId, version])}
            route={route}
            setScope={setScope}
            editorRef={paper.editorRef}
            onBack={paper.way?.go}
            onClose={paper.workspace.close}
            leave={paper.workspace.leave}
          />
        </Suspense>
      );
    case "paper":
      return <PaperWorkbench {...paper} />;
  }
}
