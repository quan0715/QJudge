import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/kit";
import type { AdminPanelProps } from "../../../modules/types";
import ContestSubmissionListScreen from "../../ContestSubmissionListScreen";
import ContestWorkbenchScreen from "../../settings/ContestWorkbenchScreen";
import { ExamHeaderActions, useRequestExamStep } from "../ExamWorkspaceSlots";

export default function GradeStep(props: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const requestStep = useRequestExamStep();
  if (!props.contest) return null;
  const finish = <Button kind="primary" onClick={() => requestStep("results")}>{t("examWorkspace.grade.finish")}</Button>;
  return <>
    {props.contest.contestType === "coding" ? <>
      <ExamHeaderActions>{finish}</ExamHeaderActions>
      <ContestSubmissionListScreen embedded />
    </> : <ContestWorkbenchScreen {...props} workspaceMode="grade" gradeAction={finish} />}
  </>;
}
