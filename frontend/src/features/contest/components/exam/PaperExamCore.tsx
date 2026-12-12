import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { QuestionStepper } from "@/shared/layout/QuestionStepper";
import { useRegisterContestRuntimeNavigator } from "@/features/contest/contexts";
import type { ExamItem } from "../../types/exam.types";

interface PaperExamCoreProps {
  items: ExamItem[];
  answeredIds: Set<string>;
  markedIds?: Set<string>;
  unsavedIds?: ReadonlySet<string>;
  renderHeader?: (item: ExamItem, index: number, select: (index: number) => void) => React.ReactNode;
  renderItem: (item: ExamItem, index: number, footer?: React.ReactNode) => React.ReactNode;
  styles: Record<string, string>;
  syncIndex?: number | null;
  onActiveIndexChange?: (prevIndex: number, nextIndex: number) => void;
}

export const PaperExamCore: React.FC<PaperExamCoreProps> = ({
  items,
  answeredIds,
  markedIds,
  unsavedIds,
  renderHeader,
  renderItem,
  styles,
  syncIndex,
  onActiveIndexChange,
}) => {
  const { t } = useTranslation("contest");

  // In answering mode a deep link selects the initial question, but must not
  // keep overriding subsequent sidebar / previous / next navigation.
  const [workspaceSelection, setWorkspaceSelection] = useState({ request: syncIndex, index: syncIndex ?? 0 });
  const prevIndexRef = useRef<number | null>(null);
  const maxIndex = items.length > 0 ? items.length - 1 : 0;
  const isSyncIndexActive = syncIndex != null && syncIndex >= 0 && syncIndex < items.length;
  if (workspaceSelection.request !== syncIndex) {
    setWorkspaceSelection({ request: syncIndex, index: isSyncIndexActive ? syncIndex : workspaceSelection.index });
  }
  const activeIndex = Math.max(0, Math.min(workspaceSelection.index, maxIndex));
  const selectQuestion = useCallback((index: number) => {
    setWorkspaceSelection(previous => ({ ...previous, index: Math.max(0, Math.min(index, maxIndex)) }));
  }, [maxIndex]);

  useEffect(() => {
    const previous = prevIndexRef.current;
    if (previous !== null && previous !== activeIndex) onActiveIndexChange?.(previous, activeIndex);
    prevIndexRef.current = activeIndex;
  }, [activeIndex, onActiveIndexChange]);

  const navigatorState = useMemo(
    () => ({ items, activeIndex, answeredIds, markedIds, unsavedIds, onSelect: selectQuestion }),
    [activeIndex, answeredIds, items, markedIds, unsavedIds, selectQuestion],
  );
  useRegisterContestRuntimeNavigator(navigatorState);

  const item = items[activeIndex];

  return (
    <div className={styles.container}>
      {item && renderHeader?.(item, activeIndex, selectQuestion)}
      <div className={styles.body}>
        {item && (
          <div className={styles.singleContent}>
            {renderItem(item, activeIndex, renderHeader ? undefined : (
              <QuestionStepper index={activeIndex} total={items.length} onChange={selectQuestion}
                previousLabel={t("answering.navigation.prevQuestion")} nextLabel={t("answering.navigation.nextQuestion")} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default PaperExamCore;
