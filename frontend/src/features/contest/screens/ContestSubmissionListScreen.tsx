import { getLanguageLabel } from "@/shared/utils/format";
import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  Pagination,
  Dropdown,
} from "@carbon/react";
import { Renew } from "@popcornt/ui";
import { useQuery } from "@tanstack/react-query";
import { getContestProblem } from "@/infrastructure/api/repositories/contestProblems.repository";
import ProblemPreview from "@/shared/ui/problem/ProblemPreview";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { SubmissionDetailModal } from "@/features/submissions/components";
import { SubmissionStatusBadge } from "@/shared/ui/tag";
import { BlockHeader } from "@/shared/ui/dashboard";
import { Button as KitButton, SkeletonLine, Spinner, TextLink, Dialog, DialogBar, DialogTitle, DialogBody, DialogClose } from "@/shared/ui/kit";
import styles from "./ContestSubmissionListScreen.module.scss";
import { useContest } from "@/features/contest/contexts/ContestContext";
import { useContestSubmissions } from "@/features/contest/hooks/useContestSubmissions";

function ProblemTitle({ contestId, bindingId, title }: { contestId: string; bindingId: string; title: string }) {
  const { t } = useTranslation("common");
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ["contestProblemPreview", contestId, bindingId],
    queryFn: async () => (await getContestProblem(contestId, bindingId)) ?? null,
    enabled: open,
    retry: false,
  });
  return <>
    <TextLink onClick={() => setOpen(true)} aria-haspopup="dialog">{title}</TextLink>
    <Dialog open={open} onClose={() => setOpen(false)} size="lg">
      <DialogBar><DialogTitle>{title}</DialogTitle><DialogClose label={t("button.close")} /></DialogBar>
      <DialogBody>
        {query.isFetching ? <SkeletonLine /> : query.data ? <ProblemPreview problem={query.data} compact /> :
          <div role="alert">{t("message.noData")} <KitButton kind="ghost" onClick={() => void query.refetch()}>{t("button.retry")}</KitButton></div>}
      </DialogBody>
    </Dialog>
  </>;
}

const ContestSubmissionListScreen = () => {
  const { t, i18n } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { contestId } = useParams<{ contestId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  // The results step links a student here; the filter lives in the URL so the link can set it.
  const studentFilter = searchParams.get("grading_student");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const problemFilter = searchParams.get("problem") ?? "all";
  const setProblemFilter = (problemId: string) => setSearchParams((previous) => {
    const next = new URLSearchParams(previous);
    if (problemId === "all") next.delete("problem");
    else next.set("problem", problemId);
    return next;
  }, { replace: true });
  const [pagedFilters, setPagedFilters] = useState({ statusFilter, problemFilter, studentFilter });
  if (pagedFilters.statusFilter !== statusFilter || pagedFilters.problemFilter !== problemFilter
    || pagedFilters.studentFilter !== studentFilter) {
    setPagedFilters({ statusFilter, problemFilter, studentFilter });
    setPage(1);
  }
  const { user: currentUser } = useAuth();
  const clearStudentFilter = () => setSearchParams((previous) => {
    const next = new URLSearchParams(previous);
    next.delete("grading_student");
    return next;
  }, { replace: true });

  // Get contest problems from context
  const { contest } = useContest();
  const problems = contest?.problems || [];

  // Use React Query hook for fetching submissions
  const { data, isLoading, isFetching, refetch } = useContestSubmissions({
    contestId: contestId || "",
    page,
    pageSize,
    statusFilter,
    problemFilter,
    userId: studentFilter ?? undefined,
  });

  const submissions = data?.results || [];
  const totalItems = data?.count || 0;

  const statusOptions: Array<{ id: string; label: string }> = [
    { id: "all", label: t("submissions.allStatus") },
    { id: "AC", label: t("submissions.ac") },
    { id: "WA", label: t("submissions.wa") },
    { id: "TLE", label: t("submissions.tle") },
    { id: "MLE", label: t("submissions.mle") },
    { id: "RE", label: t("submissions.re") },
    { id: "CE", label: t("submissions.ce") },
    { id: "pending", label: t("submissions.pending") },
    { id: "judging", label: t("submissions.judging") },
  ];

  const handleRefresh = () => {
    refetch();
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleString(i18n.language || "zh-TW", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  };

  const handleSubmissionClick = (submissionId: string) => {
    setSearchParams((prev) => {
      prev.set("submission_id", submissionId);
      return prev;
    });
  };

  const handleCloseModal = () => {
    setSearchParams((prev) => {
      prev.delete("submission_id");
      return prev;
    });
  };

  const headers = [
    { key: "status", header: t("submissions.status") },
    { key: "problem", header: t("submissions.problem") },
    { key: "username", header: t("submissions.user") },
    { key: "language", header: t("submissions.language") },
    { key: "score", header: t("submissions.score") },
    { key: "time", header: t("submissions.time") },
    { key: "created_at", header: t("submissions.submittedAt") },
    { key: "actions", header: tc("table.actions") },
  ] as const;

  const rows = submissions.map(submission => {
    const canView = Boolean(contest?.permissions?.canViewAllSubmissions ||
      (currentUser && String(currentUser.id) === String(submission.userId)));
    const problem = problems.find(p => p.problemId === submission.problemId);
    const title = [problem?.label, problem?.title || submission.problemTitle].filter(Boolean).join(". ") || "—";
    return {
      id: submission.id,
      status: <SubmissionStatusBadge status={submission.status} />,
      problem: title,
      username: submission.username || "—",
      language: getLanguageLabel(submission.language),
      score: submission.score ?? "—",
      time: submission.execTime == null ? "—" : submission.execTime + " ms",
      created_at: submission.createdAt ? formatDate(submission.createdAt) : "—",
      actions: canView ? (
        <TextLink onClick={() => handleSubmissionClick(submission.id)} aria-haspopup="dialog">
          {t("submissions.viewDetails")}
        </TextLink>
      ) : t("submissions.noPermission"),
      canView,
    };
  });

  // Show initial loading state
  const showSkeleton = isLoading && submissions.length === 0;

  const title = showSkeleton
    ? t("submissions.title")
    : t("submissions.titleWithCount", { count: totalItems });
  const refreshAction = (
    <KitButton kind="ghost" onClick={handleRefresh} disabled={isFetching}>
      {isFetching ? <Spinner label={t("submissions.refreshing")} /> : <><Renew />{t("submissions.refresh")}</>}
    </KitButton>
  );
  const filters = (
    <div className={styles.filters}>
      <Dropdown
        id="problem-filter"
        titleText=""
        label={t("submissions.selectProblem")}
        items={[
          { id: "all", label: t("submissions.allProblems") },
          ...problems.map((p) => ({
            id: p.problemId,
            label: `${p.label}. ${p.title}`,
          })),
        ]}
        itemToString={(item) => (item ? item.label : "")}
        selectedItem={
          problemFilter === "all"
            ? { id: "all", label: t("submissions.allProblems") }
            : {
                id: problemFilter,
                label: `${
                  problems.find((p) => p.problemId === problemFilter)
                    ?.label || ""
                }. ${
                  problems.find((p) => p.problemId === problemFilter)
                    ?.title || ""
                }`,
              }
        }
        onChange={({ selectedItem }: { selectedItem?: { id: string; label: string } | null }) => {
          if (selectedItem) {
            setProblemFilter(selectedItem.id);
          }
        }}
      />

      <Dropdown
        id="status-filter"
        titleText=""
        label={t("submissions.selectStatus")}
        items={statusOptions}
        itemToString={(item) => (item ? item.label : "")}
        selectedItem={
          statusOptions.find((s) => s.id === statusFilter) || null
        }
        onChange={({ selectedItem }: { selectedItem?: { id: string; label: string } | null }) => {
          if (selectedItem) {
            setStatusFilter(selectedItem.id);
          }
        }}
      />

      {studentFilter && (
        <KitButton kind="ghost" size="sm" onClick={clearStudentFilter}>
          {t("submissions.clearStudentFilter")}
        </KitButton>
      )}
    </div>
  );
  const table = (
    <>
      <div className={styles.tableScroll}>
        <table className={styles.table} aria-label={title}>
          <thead><tr>{headers.map(h => <th scope="col" key={h.key}>{h.header}</th>)}</tr></thead>
          <tbody>
            {showSkeleton ? Array.from({ length: 10 }, (_, i) => (
              <tr key={i}>{headers.map(h => <td key={h.key}><SkeletonLine width="80%" /></td>)}</tr>
            )) : rows.length === 0 ? (
              <tr><td colSpan={headers.length}>{tc("message.noData")}</td></tr>
            ) : rows.map(row => (
              <tr key={row.id} data-clickable={row.canView || undefined}
                onClick={row.canView ? e => {
                  if (!(e.target as Element).closest("button")) handleSubmissionClick(row.id);
                } : undefined}>
                {headers.map(h => <td key={h.key} data-column={h.key}>{row[h.key]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={styles.paginationScroll}>
        <Pagination
          totalItems={totalItems}
          backwardText={tc("pagination.previous")}
          forwardText={tc("pagination.next")}
          itemsPerPageText={tc("pagination.itemsPerPage")}
          page={page}
          pageSize={pageSize}
          pageSizes={[10, 20, 50, 100]}
          size="md"
          onChange={({ page: newPage, pageSize: newPageSize }: { page: number; pageSize: number }) => {
            setPage(newPage);
            setPageSize(newPageSize);
          }}
          style={{ borderTop: "1px solid var(--cds-border-subtle)" }}
        />
      </div>
    </>
  );

  return (
    <>
      <section className={styles.embedded}>
        <BlockHeader title={title} actions={refreshAction} />
        {filters}
        {table}
      </section>
      <SubmissionDetailModal
        submissionId={searchParams.get("submission_id")}
        isOpen={!!searchParams.get("submission_id")}
        onClose={handleCloseModal}
        renderProblemTitle={submission => {
          const problem = problems.find(p => p.problemId === submission.problemId);
          if (!contestId || !problem || (submission.contestId && submission.contestId !== contestId)) {
            return submission.problem?.title || submission.problemTitle || t("submissions.problem");
          }
          return <ProblemTitle contestId={contestId} bindingId={problem.id}
            title={[problem.label, problem.title].filter(Boolean).join(". ")} />;
        }}
      />
    </>
  );
};

export default ContestSubmissionListScreen;
