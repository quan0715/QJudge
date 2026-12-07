import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Download, Launch } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import {
  MobileNavHeader,
  MobileNavItem,
  MobileNavSection,
} from "@/features/app/components/workspace/MobileNavDrawer";
import { TeacherBrand, TeacherClassroomSwitcher, TeacherWorkspaceActions } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { getClassroom } from "@/infrastructure/api/repositories/classroom.repository";
import { usePublishPageContext } from "@/shared/contexts/PageContextProvider";
import { AppShellMenuButton, ExamTypeIllustration, FlushToolbar, ToolbarDivider, ToolbarSegment, ToolbarSpacer, Switcher } from "@/shared/ui/kit";
import { getExamPreviewPath } from "../../domain/contestRoutePolicy";
import { examStepPath, type ExamStep } from "../../domain/examLifecycle";
import { ENTRIES, entryStep, stepEntry } from "./steps/overview/overviewModel";
import styles from "./ExamWorkspaceScreen.module.scss";

type Props = {
  /** Null on the overview; the steps themselves are tabs in the step header. */
  classroomId: string; contest: ContestDetail; step: ExamStep | null;
  requestStep: (step: ExamStep | null) => void; goTo: (path: string) => void;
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
  const currentEntry = step ? stepEntry(step) : null;

  return (
    <nav aria-label={t("examWorkspace.navigation")}>
      <MobileNavHeader
        leading={<ArrowLeft size={16} aria-hidden="true" />}
        title={classroom?.name ?? t("examWorkspace.backToClassroom", "返回教室")}
        onClick={() => goTo("/classrooms/" + classroomId)}
      />
      <MobileNavSection title={contest.name}>
        <MobileNavItem
          label={t("examWorkspace.steps.overview")}
          active={step === null}
          onClick={() => requestStep(null)}
        />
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

export function ExamTopBar({ classroomId, contest, step, requestStep, goTo, onExport }: Props) {
  const { t } = useTranslation("contest");
  const { data: classroom } = useQuery({
    queryKey: ["teacher-classroom", classroomId], queryFn: async () => (await getClassroom(classroomId)) ?? null,
  });
  usePublishPageContext({ type: "contest", label: contest.name, ids: { contest_id: contest.id } });
  const previewPath = getExamPreviewPath(classroomId, contest.id);
  const exams = classroom?.contests.map((exam) => ({
    id: exam.contestId,
    label: exam.contestName,
    current: exam.contestId === contest.id,
    leading: <ExamTypeIllustration type={exam.contestType} size="xs" />,
  })) ?? [];
  if (!exams.some((exam) => exam.current)) {
    exams.unshift({
      id: contest.id,
      label: contest.name,
      current: true,
      leading: <ExamTypeIllustration type={contest.contestType} size="xs" />,
    });
  }
  return <div className={styles.toolbar}>
    <FlushToolbar label={t("examWorkspace.navigation")}>
      <AppShellMenuButton />
      <TeacherBrand />
      <span className={styles.desktopExamNav}>
        <span className={styles.classroomTrail}>
          <ToolbarDivider />
          <TeacherClassroomSwitcher classroomId={classroomId} classroom={classroom ?? undefined} goTo={goTo} />
          <span className={styles.breadcrumbSep} aria-hidden="true">
            <svg width="12" height="20" viewBox="0 0 12 20" fill="none">
              <line x1="9.5" y1="2.5" x2="2.5" y2="17.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </span>
        </span>
        <span className={styles.examSwitcherWrap}>
          <Switcher
            triggerTestId="exam-switcher-trigger"
            label={contest.name}
            leading={<ExamTypeIllustration type={contest.contestType} size="xs" />}
            items={exams}
            onSelect={(id) => { if (id !== contest.id) goTo(examStepPath(classroomId, id)); }}
          />
        </span>
        <ToolbarDivider />
        <ToolbarSegment to={examStepPath(classroomId, contest.id)} selected={step === null} onClick={(event) => {
          event.preventDefault();
          requestStep(null);
        }}>{t("examWorkspace.steps.overview")}</ToolbarSegment>
      </span>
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
