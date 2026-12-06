import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Download, Launch } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { TeacherBrand, TeacherClassroomSwitcher, TeacherWorkspaceActions } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { getClassroom } from "@/infrastructure/api/repositories/classroom.repository";
import { usePublishPageContext } from "@/shared/contexts/PageContextProvider";
import { FlushToolbar, ToolbarDivider, ToolbarSegment, ToolbarSpacer, Switcher } from "@/shared/ui/kit";
import { getExamPreviewPath } from "../../domain/contestRoutePolicy";
import { examStepPath, type ExamStep } from "../../domain/examLifecycle";
import styles from "./ExamWorkspaceScreen.module.scss";

type Props = {
  /** Null on the overview; the steps themselves are tabs in the step header. */
  classroomId: string; contest: ContestDetail; step: ExamStep | null;
  requestStep: (step: ExamStep | null) => void; goTo: (path: string) => void;
  onExport?: () => void;
};

export function ExamTopBar({ classroomId, contest, step, requestStep, goTo, onExport }: Props) {
  const { t } = useTranslation("contest");
  const { data: classroom } = useQuery({
    queryKey: ["teacher-classroom", classroomId], queryFn: async () => (await getClassroom(classroomId)) ?? null,
  });
  usePublishPageContext({ type: "contest", label: contest.name, ids: { contest_id: contest.id } });
  const previewPath = getExamPreviewPath(classroomId, contest.id);
  const exams = classroom?.contests.map((exam) => ({ id: exam.contestId, label: exam.contestName, current: exam.contestId === contest.id })) ?? [];
  if (!exams.some((exam) => exam.current)) exams.unshift({ id: contest.id, label: contest.name, current: true });
  return <div className={styles.toolbar}>
    <FlushToolbar label={t("examWorkspace.navigation")}>
      <TeacherBrand /><ToolbarDivider />
      <TeacherClassroomSwitcher classroomId={classroomId} classroom={classroom ?? undefined} goTo={goTo} />
      <span className={styles.chevron} aria-hidden="true">›</span>
      <Switcher label={contest.name} items={exams} onSelect={(id) => { if (id !== contest.id) goTo(examStepPath(classroomId, id)); }} />
      <ToolbarDivider />
      <ToolbarSegment to={examStepPath(classroomId, contest.id)} selected={step === null} onClick={(event) => {
        event.preventDefault();
        requestStep(null);
      }}>{t("examWorkspace.steps.overview")}</ToolbarSegment>
      <ToolbarSpacer />
      {onExport && (
        <>
          <ToolbarDivider />
          <ToolbarSegment onClick={onExport}>
            <Download size={15} aria-hidden="true" />
            {t("adminLayout.header.exportFiles", "匯出檔案")}
          </ToolbarSegment>
        </>
      )}
      <ToolbarDivider />
      <ToolbarSegment
        to={previewPath}
        onClick={(event) => {
          event.preventDefault();
          window.open(previewPath, "_blank", "noopener");
        }}
      >
        <Launch size={15} aria-hidden="true" />
        {t("examWorkspace.topBar.examPreview", "考試預覽")}
      </ToolbarSegment>
      <TeacherWorkspaceActions />
    </FlushToolbar>
  </div>;
}
