import { useOutletContext, useSearchParams } from "react-router-dom";
import { SubmissionDetailModal } from "@/features/submissions/components";
import { useContest } from "@/features/contest/contexts/ContestContext";
import { StudentExamReport } from "@/features/contest/components/workspace/overview/StudentExamReport";
import type { OutletActions } from "@/features/contest/components/workspace/StudentExamWorkspace";
import { ContestPageSkeleton } from "./ContestDashboardScreen";

/** The student's graded report; a submission opened from its records shows in a dialog over it. */
const ContestReportScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { contest } = useContest();
  const actions = useOutletContext<OutletActions>();
  const selectedSubmissionId = searchParams.get("submissionId");
  if (!contest) return <ContestPageSkeleton />;
  return (
    <>
      <StudentExamReport contest={contest} onRefreshContest={actions?.refreshContest} />
      {selectedSubmissionId && (
        <SubmissionDetailModal
          isOpen
          submissionId={selectedSubmissionId}
          onClose={() =>
            setSearchParams((previous) => {
              const next = new URLSearchParams(previous);
              next.delete("submissionId");
              return next;
            })
          }
        />
      )}
    </>
  );
};

export default ContestReportScreen;
