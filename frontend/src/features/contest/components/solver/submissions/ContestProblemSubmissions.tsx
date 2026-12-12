import React from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight } from "@carbon/icons-react";
import { Button, Select, SkeletonLine } from "@/shared/ui/kit";
import { useContestSubmissions } from "@/features/contest/hooks/useContestSubmissions";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { SubmissionDetailModal, SubmissionTable } from "@/features/submissions/components";
import styles from "./ContestProblemSubmissions.module.scss";

interface ContestProblemSubmissionsProps {
  contestId: string;
  // Expects CodingProblem.id (NOT ContestQuestionBinding.id) — the /submissions
  // list filter targets Submission.problem FK, which points at CodingProblem.
  codingProblemId: string;
  userId?: string;
  /** Replaces the default empty notification, e.g. inside the exam workspace. */
  emptyState?: React.ReactNode;
}

/**
 * ContestProblemSubmissions - Shows user's submissions for a specific problem
 * within a contest context
 */
const ContestProblemSubmissions: React.FC<ContestProblemSubmissionsProps> = ({
  contestId,
  codingProblemId,
  userId,
  emptyState,
}) => {
  const { t } = useTranslation("contest");
  const { t: history } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding.history" });
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [selectedSubmissionId, setSelectedSubmissionId] = React.useState<string | null>(null);
  const { user: currentUser } = useAuth();

  // Fetch submissions for this problem, filtered by current user
  const { data, isLoading, isError, error } = useContestSubmissions({
    contestId,
    page,
    pageSize,
    problemFilter: codingProblemId,
    userId: userId ?? currentUser?.id,
    enabled: !!(userId ?? currentUser?.id),
    refetchOnOpen: true,
  });

  const submissions = data?.results || [];

  const pageCount = Math.ceil((data?.count ?? 0) / pageSize);

  if (isLoading && submissions.length === 0) {
    return (
      <div className={styles.loading} aria-busy="true">
        <SkeletonLine />
        <SkeletonLine width="90%" />
        <SkeletonLine width="96%" />
      </div>
    );
  }

  return (
    <div className={styles.history}>
      {isError ? (
        <p className={styles.message} role="alert">{t("dashboard.submissionsLoadFailed", "無法載入提交紀錄")} {error.message}</p>
      ) : submissions.length === 0 ? (
        emptyState ?? <p className={styles.message}>{history("empty")}</p>
      ) : (
        <SubmissionTable submissions={submissions} onViewDetails={setSelectedSubmissionId} />
      )}

      {(data?.count ?? 0) > 20 && (
        <div className={styles.pages}>
          <Select label={history("pageSize")} hideLabel value={String(pageSize)}
            options={[20, 50, 100].map(size => ({ value: String(size), label: String(size) }))}
            onChange={value => { setPageSize(Number(value)); setPage(1); }} />
          <Button kind="ghost" size="sm" aria-label={history("previous")} disabled={page <= 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={16} />
          </Button>
          <span>{page} / {pageCount}</span>
          <Button kind="ghost" size="sm" aria-label={history("next")} disabled={page >= pageCount} onClick={() => setPage(page + 1)}>
            <ChevronRight size={16} />
          </Button>
        </div>
      )}
      <SubmissionDetailModal
        submissionId={selectedSubmissionId}
        isOpen={!!selectedSubmissionId}
        onClose={() => setSelectedSubmissionId(null)}
      />
    </div>
  );
};

export default ContestProblemSubmissions;
