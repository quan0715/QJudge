import React, { useEffect, useRef } from "react";
import { Button } from "@/shared/ui/kit";
import { Add, Locked } from "@carbon/icons-react";
import type { TestCaseStatus } from "@/core/entities/submission.entity";
import styles from "./TestCaseSidebarList.module.scss";

export interface TestCaseListItem {
  id: string;
  status?: TestCaseStatus; // Optional in edit mode
  label: string;
  isHidden?: boolean;
}

export interface TestCaseGroup {
  sample: TestCaseListItem[];
  custom: TestCaseListItem[];
}

export interface TestCaseSidebarListLabels {
  addAction: string;
}

interface TestCaseSidebarListProps {
  selectedIndex: number;
  onSelect: (index: number) => void;
  groupedCases: TestCaseGroup;
  onAdd?: () => void;
  labels?: Partial<TestCaseSidebarListLabels>;
}

const DEFAULT_LABELS: TestCaseSidebarListLabels = {
  addAction: "Add test case",
};

export const TestCaseSidebarList: React.FC<TestCaseSidebarListProps> = ({
  selectedIndex,
  onSelect,
  groupedCases,
  onAdd,
  labels,
}) => {
  const resolvedLabels = { ...DEFAULT_LABELS, ...labels };
  const { sample, custom } = groupedCases;
  const allCases = [...sample, ...custom];

  const items = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = items.current;
    if (!list) return;
    const reveal = () => {
      const active = list.children[selectedIndex];
      if (!active) return;
      const bounds = list.getBoundingClientRect();
      const row = active.getBoundingClientRect();
      if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
      else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [selectedIndex]);

  return (
    <div className={styles.list}>
      <div ref={items} className={styles.items}>
        {allCases.map((item, index) => (
          <Button
            key={item.id}
            kind="ghost"
            aria-pressed={selectedIndex === index}
            onClick={() => onSelect(index)}
            className={styles.item}
          >
            {item.isHidden && <Locked size={14} aria-hidden="true" />}
            {item.label}
          </Button>
        ))}
      </div>
      {onAdd && (
        <Button kind="ghost" onClick={onAdd} className={styles.addItem}>
          <Add size={16} aria-hidden="true" />
          {resolvedLabels.addAction}
        </Button>
      )}
    </div>
  );
};

export default TestCaseSidebarList;
