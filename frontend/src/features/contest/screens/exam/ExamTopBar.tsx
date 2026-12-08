import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Download, Launch } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import {
  MobileNavHeader,
  MobileNavItem,
  MobileNavSection,
} from "@/features/app/components/workspace/MobileNavDrawer";
import { TeacherWorkspaceActions } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { getClassroom } from "@/infrastructure/api/repositories/classroom.repository";
import { usePublishPageContext } from "@/shared/contexts/PageContextProvider";
import { ExamTypeIllustration, FlushToolbar, ToolbarDivider, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import { getExamPreviewPath } from "../../domain/contestRoutePolicy";
import { examStepPath, type ExamStep } from "../../domain/examLifecycle";
import { ENTRIES, entryStep, stepEntry } from "./steps/overview/overviewModel";
import styles from "./ExamWorkspaceScreen.module.scss";

type Props = {
  classroomId: string; contest: ContestDetail; step: ExamStep;
  requestStep: (step: ExamStep) => void; goTo: (path: string) => void;
  onExport?: () => void;
};

export function ExamMobileNav({ classroomId, contest, step, requestStep, goTo, onExport }: Props) {
  const { t } = useTranslation("contest");
  const { data: classroom } = useQuery({
    queryKey: ["teacher-classroom", classroomId],
    queryFn: async () => (await getClassroom(classroomId)) ?? null,
  });
  const previewPath = getExamPreviewPath(classroomId, contest.id);
  const exams = classroom?.contests ?? [];
  const currentEntry = stepEntry(step);

  return (
    <nav aria-label={t("examWorkspace.navigation")}>
      <MobileNavHeader
        leading={<ArrowLeft size={16} aria-hidden="true" />}
        title={classroom?.name ?? t("examWorkspace.backToClassroom", "返回教室")}
        onClick={() => goTo("/classrooms/" + classroomId)}
      />
      <MobileNavSection title={contest.name}>
        {ENTRIES.map((key) => {
          const target = entryStep(key, contest.status);
          return (
            <MobileNavItem
              key={key}
              label={t("examWorkspace.overview.entry." + key)}
              active={currentEntry === key}
              onClick={() => requestStep(currentEntry === key ? step : target)}
            />
          );
        })}
      </MobileNavSection>
      <MobileNavSection title={t("examWorkspace.topBar.tools", "工具")}>
        {onExport && (
          <MobileNavItem
            leading={<Download size={16} aria-hidden="true" />}
            label={t("adminLayout.header.exportFiles", "匯出檔案")}
            onClick={onExport}
          />
        )}
        <MobileNavItem
          leading={<Launch size={16} aria-hidden="true" />}
          label={t("examWorkspace.topBar.examPreview", "考試預覽")}
          onClick={() => window.open(previewPath, "_blank", "noopener")}
        />
      </MobileNavSection>
      {exams.length > 0 && (
        <MobileNavSection title={t("examWorkspace.topBar.switchExam", "切換考試")}>
          {exams.map((exam) => (
            <MobileNavItem
              key={exam.contestId}
              leading={<ExamTypeIllustration type={exam.contestType} size="xs" />}
              label={exam.contestName}
              active={exam.contestId === contest.id}
              onClick={() => {
                if (exam.contestId !== contest.id) goTo(examStepPath(classroomId, exam.contestId));
              }}
            />
          ))}
        </MobileNavSection>
      )}
    </nav>
  );
}

/** The strip above the card: small tools only. Where the teacher is lives at the top of the sidebar. */
export function ExamTopBar({ classroomId, contest, onExport }: Pick<Props, "classroomId" | "contest" | "onExport">) {
  const { t } = useTranslation("contest");
  usePublishPageContext({ type: "contest", label: contest.name, ids: { contest_id: contest.id } });
  const previewPath = getExamPreviewPath(classroomId, contest.id);
  return <div className={styles.toolbar}>
    <FlushToolbar label={t("examWorkspace.topBar.tools", "工具")}>
      <ToolbarSpacer />
      <span className={styles.desktopExamNav}>
        {onExport && (
          <>
            <ToolbarDivider />
            <ToolbarSegment
              onClick={onExport}
              aria-label={t("adminLayout.header.exportFiles", "匯出檔案")}
              title={t("adminLayout.header.exportFiles", "匯出檔案")}
            >
              <Download size={15} aria-hidden="true" />
              <span className={styles.actionLabel}>{t("adminLayout.header.exportFiles", "匯出檔案")}</span>
            </ToolbarSegment>
          </>
        )}
        <ToolbarDivider />
        <ToolbarSegment
          to={previewPath}
          aria-label={t("examWorkspace.topBar.examPreview", "考試預覽")}
          title={t("examWorkspace.topBar.examPreview", "考試預覽")}
          onClick={(event) => {
            event.preventDefault();
            window.open(previewPath, "_blank", "noopener");
          }}
        >
          <Launch size={15} aria-hidden="true" />
          <span className={styles.actionLabel}>{t("examWorkspace.topBar.examPreview", "考試預覽")}</span>
        </ToolbarSegment>
      </span>
      <TeacherWorkspaceActions />
    </FlushToolbar>
  </div>;
}
