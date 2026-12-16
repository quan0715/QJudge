import React, { useEffect, useRef } from "react";
import { Button, Tooltip } from "@/shared/ui/kit";
import { Add, Copy, Edit, Locked, TrashCan, View } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import type { TestCaseStatus } from "@/core/entities/submission.entity";
import { CaseChip, CaseChips } from "./CaseChip";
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
  onRemove?: (id: string) => void;
  onDuplicate?: () => void;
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
  onRemove,
  onDuplicate,
  labels,
}) => {
  const resolvedLabels = { ...DEFAULT_LABELS, ...labels };
  const { sample, custom } = groupedCases;
  const allCases = [...sample, ...custom];

  const { t } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding" });
  const items = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const activeId = allCases[selectedIndex]?.id;
  useEffect(() => {
    const list = items.current;
    if (!list) return;
    const active = list.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (restoreFocus.current) {
      restoreFocus.current = false;
      (active ?? list.querySelector("button"))?.focus({ preventScroll: true });
    }
    if (!active) return;
    const reveal = () => {
      const bounds = list.getBoundingClientRect();
      const row = active.getBoundingClientRect();
      if (row.top < bounds.top) list.scrollTop += row.top - bounds.top - 2;
      else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom + 2;
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [activeId, allCases.length]);

  const duplicate = t("duplicateCase", "複製為自訂測資");
  const remove = t("remove", "刪除測資");
  return (
    <div className={styles.list} role="group" aria-label={t("cases", "測資")}>
      <CaseChips ref={items} className={styles.items}>
        {allCases.map((item, index) => {
          const Icon = item.isHidden ? Locked : index < sample.length ? View : Edit;
          return (
            <CaseChip key={item.id} number={index + 1} icon={<Icon size={14} />}
              aria-label={item.label} title={item.label}
              aria-pressed={selectedIndex === index} onClick={() => onSelect(index)} />
          );
        })}
        {onAdd && (
          <CaseChip icon={<Add size={16} />} aria-label={resolvedLabels.addAction}
            title={resolvedLabels.addAction} onClick={onAdd} />
        )}
      </CaseChips>
      {onRemove && activeId && selectedIndex >= sample.length && !allCases[selectedIndex].isHidden && (
        <Tooltip label={remove}>
          <Button kind="ghost" size="sm" aria-label={remove} className={styles.remove}
            onClick={() => {
              restoreFocus.current = true;
              onRemove(activeId);
            }}>
            <TrashCan size={16} aria-hidden="true" />
          </Button>
        </Tooltip>
      )}
      {onDuplicate && sample[selectedIndex] && !sample[selectedIndex].isHidden && (
        <Tooltip label={duplicate}>
          <Button kind="ghost" size="sm" aria-label={duplicate} onClick={onDuplicate}>
            <Copy size={16} aria-hidden="true" />
          </Button>
        </Tooltip>
      )}
    </div>
  );
};

export default TestCaseSidebarList;
