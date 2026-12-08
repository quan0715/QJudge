import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  DataTable,
  Table,
  TableHead,
  TableRow,
  TableHeader,
  TableBody,
  TableCell,
  TableContainer,
  Pagination,
  Button,
  Dropdown,
  Toggle,
  InlineLoading,
  SkeletonText,
  Column,
  Grid,
} from "@carbon/react";
import { View, Renew } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { SubmissionDetailModal } from "@/features/submissions/components";
import { SubmissionStatusBadge } from "@/shared/ui/tag";
import SurfaceSection from "@/shared/layout/SurfaceSection";
import ContainerCard from "@/shared/layout/ContainerCard";
import { BlockHeader } from "@/shared/ui/dashboard";
import { Button as KitButton } from "@/shared/ui/kit";
import styles from "./ContestSubmissionListScreen.module.scss";
import { useContest } from "@/features/contest/contexts/ContestContext";
import { useContestSubmissions } from "@/features/contest/hooks/useContestSubmissions";

export interface ContestSubmissionListScreenProps {
  maxWidth?: string;
  embedded?: boolean;
  statusFilter?: string;
  problemFilter?: string;
  onStatusFilterChange?: (value: string) => void;
  onProblemFilterChange?: (value: string) => void;
  hideEmbeddedToolbar?: boolean;
}

const ContestSubmissionListScreen: React.FC<ContestSubmissionListScreenProps> = ({
  maxWidth,
  embedded = false,
  statusFilter: controlledStatusFilter,
  problemFilter: controlledProblemFilter,
  onStatusFilterChange,
  onProblemFilterChange,
  hideEmbeddedToolbar = false,
}) => {
  const { t, i18n } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { contestId } = useParams<{ contestId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  // The results step links a student here; the filter lives in the URL so the link can set it.
  const studentFilter = embedded ? searchParams.get("grading_student") : null;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [localStatusFilter, setLocalStatusFilter] = useState<string>("all");
  const [localProblemFilter, setLocalProblemFilter] = useState<string>("all");
  const statusFilter = controlledStatusFilter ?? localStatusFilter;
  const problemFilter = controlledProblemFilter ?? localProblemFilter;
  // Any filter change -- local or from a parent that controls the filters --
  // starts from page 1; the old page may not exist under a narrower filter.
  const [pagedFilters, setPagedFilters] = useState({ statusFilter, problemFilter, studentFilter });
  if (pagedFilters.statusFilter !== statusFilter || pagedFilters.problemFilter !== problemFilter
    || pagedFilters.studentFilter !== studentFilter) {
    setPagedFilters({ statusFilter, problemFilter, studentFilter });
    setPage(1);
  }
  const [onlyMine, setOnlyMine] = useState(false);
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
    userId: studentFilter ?? (!embedded && onlyMine && currentUser?.id ? currentUser.id : undefined),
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

  const handleStatusFilterChange = (value: string) => {
    if (controlledStatusFilter === undefined) setLocalStatusFilter(value);
    onStatusFilterChange?.(value);
  };

  const handleProblemFilterChange = (value: string) => {
    if (controlledProblemFilter === undefined) setLocalProblemFilter(value);
    onProblemFilterChange?.(value);
  };

  const getStatusBadge = (status: string) => {
    return <SubmissionStatusBadge status={status} size="sm" />;
  };

  const getLanguageLabel = (lang: string) => {
    const langMap: Record<string, string> = {
      cpp: "C++",
      python: "Python",
      java: "Java",
      javascript: "JavaScript",
      c: "C",
    };
    return langMap[lang] || lang;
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
  ];

  const rows = submissions.map((sub) => {
    const submission = sub as {
      id: string | number;
      status: string;
      username?: string | null;
      language?: string | null;
      score?: number | null;
      execTime?: number | null;
      createdAt?: string | null;
      problemId?: string | null;
      problemTitle?: string | null;
    };
    const isOwner = submission.username === currentUser?.username;
    const isAdminOrTeacher =
      contest?.permissions?.canViewAllSubmissions ?? false;
    const canView = isOwner || isAdminOrTeacher;

    const problemInfo = problems.find(
      (p) => p.problemId === submission.problemId
    );
    const displayTitle =
      submission.problemTitle ||
      problemInfo?.title ||
      `Problem ${submission.problemId}`;
    const displayLabel = problemInfo?.label || "";

    return {
      id: submission.id.toString(),
      status: getStatusBadge(submission.status),
      problem: (
        <span style={{ fontWeight: 500 }}>
          {displayLabel ? `${displayLabel}. ${displayTitle}` : displayTitle}
        </span>
      ),
      username: submission.username || "Unknown",
      language: getLanguageLabel(submission.language || ""),
      score: submission.score ?? 0,
      time: submission.execTime !== undefined ? `${submission.execTime} ms` : "-",
      created_at: submission.createdAt ? formatDate(submission.createdAt) : "-",
      actions: (
        <Button
          kind="ghost"
          size="sm"
          renderIcon={View}
          iconDescription={
            canView
              ? t("submissions.viewDetails")
              : t("submissions.noPermission")
          }
          hasIconOnly
          disabled={!canView}
          onClick={(e) => {
            e.stopPropagation();
            if (canView) {
              handleSubmissionClick(submission.id.toString());
            }
          }}
        />
      ),
      canView,
    };
  });

  // Show initial loading state
  const showSkeleton = isLoading && submissions.length === 0;

  const title = showSkeleton
    ? t("submissions.title")
    : t("submissions.titleWithCount", { count: totalItems });
  const refreshAction = embedded ? (
    <Button
      kind="ghost"
      size="md"
      hasIconOnly
      renderIcon={isFetching ? InlineLoading : Renew}
      iconDescription={isFetching ? t("submissions.refreshing") : t("submissions.refresh")}
      tooltipPosition="left"
      onClick={handleRefresh}
      disabled={isFetching}
    />
  ) : (
    <Button
      kind="tertiary"
      renderIcon={isFetching ? InlineLoading : Renew}
      onClick={handleRefresh}
      disabled={isFetching}
      size="md"
    >
      {isFetching
        ? t("submissions.refreshing")
        : t("submissions.refresh")}
    </Button>
  );
  const filters = (
    <div className={embedded ? styles.filters : styles.sidebarFilters}>
      <Dropdown
        id="problem-filter"
        titleText={embedded ? "" : t("submissions.problemLabel")}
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
            handleProblemFilterChange(selectedItem.id);
          }
        }}
      />

      <Dropdown
        id="status-filter"
        titleText={embedded ? "" : t("submissions.statusLabel")}
        label={t("submissions.selectStatus")}
        items={statusOptions}
        itemToString={(item) => (item ? item.label : "")}
        selectedItem={
          statusOptions.find((s) => s.id === statusFilter) || null
        }
        onChange={({ selectedItem }: { selectedItem?: { id: string; label: string } | null }) => {
          if (selectedItem) {
            handleStatusFilterChange(selectedItem.id);
          }
        }}
      />

      {!embedded && currentUser && (
        <div>
          <div
            style={{
              fontSize: "0.75rem",
              color: "var(--cds-text-secondary)",
              marginBottom: "0.5rem",
            }}
          >
            {t("submissions.submitter")}
          </div>
          <Toggle
            id="only-mine-toggle"
            size="sm"
            labelText=""
            labelA={t("submissions.all")}
            labelB={t("submissions.mine")}
            toggled={onlyMine}
            onToggle={(checked: boolean) => {
              setOnlyMine(checked);
              setPage(1);
            }}
          />
        </div>
      )}

      {studentFilter && (
        <KitButton kind="ghost" size="sm" onClick={clearStudentFilter}>
          {t("submissions.clearStudentFilter")}
        </KitButton>
      )}

      {embedded ? null : refreshAction}
    </div>
  );
  const table = (
    <>
      <div className={styles.tableScroll}>
        {showSkeleton ? (
          // Skeleton loading table for initial load
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  {headers.map((header) => (
                    <TableHeader key={header.key}>
                      {header.header}
                    </TableHeader>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {Array.from({ length: 10 }).map((_, index) => (
                  <TableRow key={`skeleton-${index}`}>
                    {headers.map((header) => (
                      <TableCell key={header.key}>
                        <SkeletonText
                          width={
                            header.key === "status" ? "50px" : "80%"
                          }
                        />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <DataTable rows={rows} headers={headers}>
            {({
              rows,
              headers,
              getTableProps,
              getHeaderProps,
              getRowProps,
            }: any) => (
              <TableContainer
                title=""
                description=""
              >
                <Table {...getTableProps()} className={styles.table}>
                  <TableHead>
                    <TableRow>
                      {headers.map((header: any) => {
                        const { key, ...headerProps } = getHeaderProps({
                          header,
                        });
                        return (
                          <TableHeader {...headerProps} key={key}>
                            {header.header}
                          </TableHeader>
                        );
                      })}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((row: any) => {
                      const { key, ...rowProps } = getRowProps({ row });
                      return (
                        <TableRow
                          {...rowProps}
                          key={key}
                          onClick={() => {
                            if (row.canView) {
                              handleSubmissionClick(row.id);
                            }
                          }}
                          style={{
                            cursor: row.canView ? "pointer" : "default",
                          }}
                        >
                          {row.cells.map((cell: any) => (
                            <TableCell key={cell.id}>
                              {cell.value}
                            </TableCell>
                          ))}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </DataTable>
        )}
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
      {embedded ? (
        <section className={styles.embedded}>
          <BlockHeader
            title={title}
            actions={hideEmbeddedToolbar ? undefined : refreshAction}
          />
          {hideEmbeddedToolbar ? null : filters}
          {table}
        </section>
      ) : (
        <SurfaceSection maxWidth={maxWidth} style={{ minHeight: "100%", flex: 1 }}>
          <Grid fullWidth style={{ padding: 0 }}>
            <Column lg={4} md={8} sm={4}>
              <ContainerCard title={t("submissions.filters")} style={{ marginBottom: "1rem" }}>
                {filters}
              </ContainerCard>
            </Column>
            <Column lg={12} md={8} sm={4}>
              <ContainerCard title={title} padding="none">{table}</ContainerCard>
            </Column>
          </Grid>
        </SurfaceSection>
      )}
      <SubmissionDetailModal
        submissionId={searchParams.get("submission_id")}
        isOpen={!!searchParams.get("submission_id")}
        onClose={handleCloseModal}
      />
    </>
  );
};

export default ContestSubmissionListScreen;
