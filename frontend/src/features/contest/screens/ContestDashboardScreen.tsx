import { useExamRehearsal } from "../contexts/ExamRehearsal";
import { useOutletContext, useSearchParams } from "react-router-dom";
import { SubmissionDetailModal } from "@/features/submissions/components";
import { useContest } from "@/features/contest/contexts/ContestContext";
import { SkeletonLine } from "@/shared/ui/kit";
import { StudentExamHome } from "@/features/contest/components/workspace/overview/StudentExamHome";
import type { OutletActions } from "@/features/contest/components/workspace/StudentExamWorkspace";

/** The exam page outside answering time: when it is, what it covers and the way in. */
const ContestDashboard = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { contest } = useContest();
  const actions = useOutletContext<OutletActions>();
  const rehearsal = useExamRehearsal();
  const selectedSubmissionId = !rehearsal && searchParams.get("submissionId");

  const closeSubmission = () =>
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete("submissionId");
      return next;
    });

  if (!contest) return <ContestPageSkeleton />;

  return (
    <>
      <StudentExamHome contest={contest} onStartExam={actions?.onStartExam} onRefreshContest={actions?.refreshContest} />
      {selectedSubmissionId && (
        <SubmissionDetailModal isOpen submissionId={selectedSubmissionId} onClose={closeSubmission} />
      )}
    </>
  );
};

export function ContestPageSkeleton() {
  return (
    <div aria-busy="true">
      <SkeletonLine width="40%" size="lg" />
      <SkeletonLine width="80%" />
      <SkeletonLine width="60%" />
    </div>
  );
}

export default ContestDashboard;
