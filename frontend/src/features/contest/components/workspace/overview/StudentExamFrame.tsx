import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { ArrowLeft } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { TeacherBrand } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { FlushToolbar, PageHeader, ToolbarSpacer, ToolbarSegment } from "@/shared/ui/kit";
import type { StudentExamStatus } from "../../../domain/studentExamStatus";
import { StudentExamStatusLabel } from "../../StudentExamStatusLabel";
import { StudentIdentityMenu } from "../StudentIdentityMenu";
import styles from "./StudentExamPage.module.scss";

/**
 * One page outside answering time, with no sidebar: the bar back to the class, then the exam's title,
 * its status in the class list's words, and the page's actions.
 */
export function StudentExamFrame({
  contest,
  status,
  meta,
  actions,
  children,
}: {
  contest: ContestDetail;
  status: StudentExamStatus;
  /** Replaces the status and type line under the title. */
  meta?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation("contest");
  const { classroomId } = useParams();
  const type =
    contest.contestType === "coding"
      ? t("studentWorkspace.overview.info.coding", "程式題")
      : t("studentWorkspace.overview.info.paper", "紙本題");
  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        <FlushToolbar label={t("studentWorkspace.page.bar", "考試頁面")}>
          <TeacherBrand />
          {classroomId && (
            <ToolbarSegment to={"/classrooms/" + classroomId}>
              <ArrowLeft size={16} aria-hidden="true" />
              <span>{t("studentWorkspace.back", "返回課程")}</span>
            </ToolbarSegment>
          )}
          <ToolbarSpacer />
          <StudentIdentityMenu contest={contest} compact side="bottom" />
        </FlushToolbar>
      </div>
      <PageHeader
        variant="classroom"
        title={contest.name}
        meta={
          meta ?? (
            <span className={styles.meta}>
              <StudentExamStatusLabel status={status} />
              <span>{type}</span>
            </span>
          )
        }
        actions={actions}
      />
      <main className={styles.main}>{children}</main>
    </div>
  );
}

/** A titled band of the page; the id is what the report's section links point at. */
export function StudentExamSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className={styles.section} aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"} className={styles.sectionTitle}>
        {title}
      </h2>
      {children}
    </section>
  );
}
