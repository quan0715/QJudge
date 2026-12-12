import { StatusIndicator, ToolbarSegment, type StatusSpec } from "@/shared/ui/kit";
import styles from "./ProctorDashboard.module.scss";

export type StatusBucket<T extends string> = {
  filter: T;
  label: string;
  count: number;
  status?: StatusSpec;
};

type Props<T extends string> = {
  label: string;
  buckets: StatusBucket<T>[];
  wrap?: boolean;
  selected: T;
  onSelect: (filter: T) => void;
};

export function ProctorFilters<T extends string>({ label, buckets, selected, onSelect, wrap }: Props<T>) {
  return <div className={styles.filterTabs} role="group" aria-label={label} data-wrap={wrap || undefined}>
    {buckets.map(({ filter, label, count, status }) => (
      <ToolbarSegment key={filter} aria-pressed={selected === filter} onClick={() => onSelect(filter)}>
        {status ? <StatusIndicator {...status}>{label}</StatusIndicator> : label}
        <span className={styles.filterCount}>{count}</span>
      </ToolbarSegment>
    ))}
  </div>;
}
