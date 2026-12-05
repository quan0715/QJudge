import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { TeacherBrand, TeacherClassroomSwitcher, TeacherWorkspaceActions } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { getClassroom } from "@/infrastructure/api/repositories/classroom.repository";
import { usePublishPageContext } from "@/shared/contexts/PageContextProvider";
import { FlushToolbar, ToolbarDivider, ToolbarSegment, ToolbarSpacer, LifecycleStep, Switcher } from "@/shared/ui/kit";
import { EXAM_STEPS, examStepPath, examStepStates, type ExamStep } from "../../domain/examLifecycle";
import styles from "./ExamWorkspaceScreen.module.scss";

type Props = {
  /** Null on the overview, which leaves the step tabs out. */
  classroomId: string; contest: ContestDetail; step: ExamStep | null; natural: ExamStep;
  progress: { graded: number; pending: number } | null;
  /** Grade appeals waiting for a teacher's reply. */
  appeals: number;
  requestStep: (step: ExamStep | null) => void; goTo: (path: string) => void;
};

export function ExamTopBar({ classroomId, contest, step, natural, progress, appeals, requestStep, goTo }: Props) {
  const { t } = useTranslation("contest");
  const { data: classroom } = useQuery({
    queryKey: ["teacher-classroom", classroomId], queryFn: async () => (await getClassroom(classroomId)) ?? null,
  });
  usePublishPageContext({ type: "contest", label: contest.name, ids: { contest_id: contest.id } });
  const states = step ? examStepStates(step, natural) : null;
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
      {states && EXAM_STEPS.map((item, i) => {
        const meta = item === "grade" && progress
          ? [progress.graded + "/" + (progress.graded + progress.pending), appeals > 0 ? t("examWorkspace.grade.appealsMeta", { count: appeals }) : ""].filter(Boolean).join(" · ")
          : item === "results" && !contest.resultsPublished ? t("examWorkspace.results.unpublished") : undefined;
        return <LifecycleStep key={item} index={i + 1} state={states[item]} label={t("examWorkspace.steps." + item)}
          meta={meta} to={examStepPath(classroomId, contest.id, item)} onClick={(event) => {
            event.preventDefault();
            requestStep(item);
          }} />;
      })}
      <ToolbarSpacer /><TeacherWorkspaceActions />
    </FlushToolbar>
  </div>;
}
