import { useTranslation } from "react-i18next";
import type { AdminPanelProps } from "../../../modules/types";
import { Button } from "@/shared/ui/kit";
import ContestWorkbenchScreen from "../../settings/ContestWorkbenchScreen";
import { ExamHeaderActions, useRequestExamStep } from "../ExamWorkspaceSlots";

export default function ComposeStep(props: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const requestStep = useRequestExamStep();
  return <>
    <ExamHeaderActions>
      {props.onExport && <Button onClick={props.onExport}>{t("adminLayout.header.exportFiles")}</Button>}
      {props.onPreview && <Button onClick={props.onPreview}>{t("workbench.edit.preview")}</Button>}
      <Button kind="primary" onClick={() => requestStep("publish")}>{t("examWorkspace.compose.next")}</Button>
    </ExamHeaderActions>
    <ContestWorkbenchScreen {...props} workspaceMode="edit" />
  </>;
}
