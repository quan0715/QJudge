import { DataTable, Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from "@carbon/react";
import type { Submission } from "@/core/entities/submission.entity";
import { SubmissionVerdictTag } from "@/shared/ui/submission/SubmissionVerdictTag";
import { getLanguageLabel } from "@/shared/utils/format";

const headers = [
  { key: "status", header: "狀態" },
  { key: "language", header: "語言" },
  { key: "score", header: "得分" },
  { key: "time", header: "時間" },
  { key: "created_at", header: "提交時間" },
];

interface SubmissionTableProps {
  submissions: Submission[];
  onViewDetails: (submissionId: string) => void;
}

export function SubmissionTable({ submissions, onViewDetails }: SubmissionTableProps) {
  const rows = submissions.map((submission, index) => ({
    id: submission.id.toString() || index.toString(),
    status: <SubmissionVerdictTag status={submission.status} />,
    language: getLanguageLabel(submission.language || ""),
    score: submission.score ?? 0,
    time: `${submission.execTime ?? 0} ms`,
    created_at: new Date(submission.createdAt || "").toLocaleString("zh-TW", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  }));

  return (
    <DataTable
      rows={rows}
      headers={headers}
    >
      {({ rows, headers, getTableProps, getHeaderProps, getRowProps }: any) => (
        <TableContainer
          title=""
          description=""
          style={{
            backgroundColor: "transparent",
            padding: "0",
            boxShadow: "none",
          }}
        >
          <Table {...getTableProps()}>
            <TableHead>
              <TableRow>
                {headers.map((header: any) => {
                  const { key, ...headerProps } = getHeaderProps({ header });
                  return (
                    <TableHeader key={key} {...headerProps}>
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
                    key={key}
                    {...rowProps}
                    onClick={() => onViewDetails(row.id)}
                    style={{ cursor: "pointer" }}
                    className="submission-row submission-row--clickable"
                  >
                    {row.cells.map((cell: any) => (
                      <TableCell key={cell.id}>{cell.value}</TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </DataTable>
  );
}
