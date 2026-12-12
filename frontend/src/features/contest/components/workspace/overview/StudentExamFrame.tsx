import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { TeacherBrand } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { FlushToolbar, PageHeader, ToolbarSpacer, ToolbarSegment } from "@/shared/ui/kit";
import { StudentIdentityMenu } from "../StudentIdentityMenu";
import styles from "./StudentExamPage.module.scss";

/** The exam home keeps the focus on entry. The report retains the workspace toolbar. */
export function StudentExamFrame({
  contest,
  courseName,
  report = false,
  meta,
  actions,
  children,
}: {
  contest: ContestDetail;
  courseName?: string;
  report?: boolean;
  meta?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation("contest");
  const { classroomId } = useParams();
  const course = classroomId && "/classrooms/" + classroomId;
  const back = (
    <>
      <ArrowLeft size={16} aria-hidden="true" />
      <span>{t("studentWorkspace.back", "返回課程")}</span>
    </>
  );
  return (
    <div className={styles.page} data-home={!report || undefined}>
      {report && (
        <div className={styles.bar}>
          <FlushToolbar label={t("studentWorkspace.page.bar", "考試頁面")}>
            <TeacherBrand />
            {course && <ToolbarSegment to={course}>{back}</ToolbarSegment>}
            <ToolbarSpacer />
            <StudentIdentityMenu contest={contest} compact side="bottom" />
          </FlushToolbar>
        </div>
      )}
      <PageHeader
        variant="classroom"
        leading={!report && course && (
          <Link className={styles.course} to={course}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>{courseName || t("common:nav.classrooms", "教室")}</span>
          </Link>
        )}
        title={report ? contest.name : <span className={styles.examName}>{contest.name}</span>}
        meta={meta}
        actions={actions}
      />
      <main className={styles.main}>{children}</main>
      {!report && (
        <footer className={styles.poweredBy}>
          Powered by <BrandLockup size={16} />
        </footer>
      )}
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
