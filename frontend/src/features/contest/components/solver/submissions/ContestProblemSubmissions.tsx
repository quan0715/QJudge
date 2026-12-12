import React from "react";
import { useTranslation } from "react-i18next";
import {
  SkeletonText,
  Pagination,
  InlineNotification,
} from "@carbon/react";
import { useContestSubmissions } from "@/features/contest/hooks/useContestSubmissions";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { SubmissionDetailModal, SubmissionTable } from "@/features/submissions/components";
// Styles loaded via globals.scss (Sass Partials)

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
  const skeletonWidths = [
    "3.75rem",
    "2.5rem",
    "3.125rem",
    "3.75rem",
    "5rem",
  ];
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

  // Modal state
  const handleViewSubmission = (id: string) => {
    setSelectedSubmissionId(id);
  };

  const handleCloseModal = () => {
    setSelectedSubmissionId(null);
  };

  // Loading skeleton
  if (isLoading && submissions.length === 0) {
    return (
      <div className="contest-problem-submissions">
        <div className="contest-problem-submissions__skeleton">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="contest-problem-submissions__skeleton-row">
              <SkeletonText width={skeletonWidths[0]} />
              <SkeletonText width={skeletonWidths[1]} />
              <SkeletonText width={skeletonWidths[2]} />
              <SkeletonText width={skeletonWidths[3]} />
              <SkeletonText width={skeletonWidths[4]} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="contest-problem-submissions">
      {isError ? (
        <InlineNotification kind="error" title={t("dashboard.submissionsLoadFailed", "無法載入提交紀錄")} subtitle={error.message} hideCloseButton />
      ) : submissions.length === 0 ? (
        emptyState ?? <InlineNotification
          kind="info"
          title="尚無繳交記錄"
          subtitle="提交答案後，記錄將顯示在此處"
          lowContrast
          hideCloseButton
        />
      ) : (
        <SubmissionTable submissions={submissions} onViewDetails={handleViewSubmission} />
      )}

      {(data?.count ?? 0) > 20 && <Pagination
        page={page} pageSize={pageSize} pageSizes={[20, 50, 100]} totalItems={data?.count ?? 0}
        onChange={({ page: nextPage, pageSize: nextSize }) => { setPage(nextPage); setPageSize(nextSize); }}
      />}
      <SubmissionDetailModal
        submissionId={selectedSubmissionId}
        isOpen={!!selectedSubmissionId}
        onClose={handleCloseModal}
      />
    </div>
  );
};

export default ContestProblemSubmissions;
