import type { Key, ReactNode } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@popcornt/ui";
import { useMediaQuery } from "@/shared/hooks";
import styles from "./AdminRecords.module.scss";

interface AdminRecordsProps<T> {
  label: string;
  rows: readonly T[];
  rowKey: (row: T, index: number) => Key;
  testId?: (row: T) => string;
  columns: { key: string; label: string; cell: (row: T) => ReactNode }[];
}

/** Keep labels and actions in the same order at either viewport size. */
export function AdminRecords<T>({ label, rows, rowKey, testId, columns }: AdminRecordsProps<T>) {
  const narrow = useMediaQuery("(max-width: 672px)");
  if (narrow) {
    return (
      <ul aria-label={label} className={styles.list}>
        {rows.map((row, index) => (
          <li key={rowKey(row, index)} data-testid={testId?.(row)}>
            <dl>
              {columns.map((column) => (
                <div key={column.key}>
                  <dt>{column.label}</dt>
                  <dd>{column.cell(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Table label={label} density="compact">
      <TableHead>
        <TableRow>
          {columns.map((column) => <TableHeader key={column.key}>{column.label}</TableHeader>)}
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow key={rowKey(row, index)} data-testid={testId?.(row)}>
            {columns.map((column) => <TableCell key={column.key}>{column.cell(row)}</TableCell>)}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
