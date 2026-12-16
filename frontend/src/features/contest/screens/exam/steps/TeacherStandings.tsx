import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { Button, SkeletonBlock } from "@/shared/ui/kit";
import StudentStandingsTable from "../../../components/exam/StudentStandingsTable";
import { useOpenStudent } from "../ExamWorkspaceSlots";
import { useTeacherStandings } from "./useTeacherStandings";
import styles from "./TeacherStandings.module.scss";

export function ProctorStandings({ contest }: { contest: ContestDetail }) {
  const query = useTeacherStandings(contest, true);
  return <TeacherStandings query={query} ranked={!contest.individualDurationMinutes} proctor />;
}

export function TeacherStandings({ query, ranked, proctor, onQuestion }: {
  query: ReturnType<typeof useTeacherStandings>;
  ranked: boolean;
  proctor?: boolean;
  onQuestion?(id: string): void;
}) {
  const { t } = useTranslation("contest");
  const [params, setParams] = useSearchParams();
  const openStudent = useOpenStudent();
  const board = query.data;
  if (!board && query.isPending) return <SkeletonBlock />;
  if (query.isError) return <div className={styles.message} role="alert">
    {t("workspace.standings.failed")}
    <Button kind="ghost" onClick={() => void query.refetch()}>{t("common:button.retry")}</Button>
  </div>;
  if (!board?.rows.length) return <p className={styles.message}>{t("workspace.standings.empty")}</p>;
  return <StudentStandingsTable data={board} teacher={{
    ranked,
    selected: params.get("student"),
    onStudent: id => openStudent?.(id, board.rows.map(row => row.userId)),
    onQuestion,
    onSubmissions: (studentId, problemId) => setParams({
      [proctor ? "view" : "mode"]: "submissions",
      grading_student: studentId,
      problem: problemId,
    }),
  }} />;
}
