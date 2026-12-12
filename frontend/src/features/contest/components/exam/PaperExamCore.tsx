import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Button, Tooltip } from "@carbon/react";
import {
  ArrowLeft,
  ArrowRight,
  CenterToFit,
  ListBulleted,
} from "@carbon/icons-react";
import { ExamNavigator } from "./ExamNavigator";
import { QuestionStepper } from "@/shared/layout/QuestionStepper";
import { useRegisterContestRuntimeNavigator } from "@/features/contest/contexts";
import type { ExamItem, ExamViewMode } from "../../types/exam.types";

function useScrollDirection(ref: React.RefObject<HTMLElement | null>) {
  const [visible, setVisible] = useState(true);
  const lastY = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onScroll = () => {
      const y = el.scrollTop;
      if (y < 10) {
        setVisible(true);
      } else if (y < lastY.current) {
        setVisible(true);
      } else if (y > lastY.current + 5) {
        setVisible(false);
      }
      lastY.current = y;
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [ref]);

  return visible;
}

interface PaperExamCoreProps {
  workbench?: boolean;
  renderHeader?: (item: ExamItem, index: number, select: (index: number) => void) => React.ReactNode;
  items: ExamItem[];
  answeredIds: Set<string>;
  markedIds?: Set<string>;
  toolbarLeft?: React.ReactNode;
  toolbarCenter?: React.ReactNode;
  showToolbar?: boolean;
  externalNavigator?: boolean;
  overviewLabel?: string;
  onSelectOverview?: () => void;
  renderItem: (item: ExamItem, index: number, mode: ExamViewMode, footer?: React.ReactNode) => React.ReactNode;
  styles: Record<string, string>;
  syncIndex?: number | null;
  onActiveIndexChange?: (prevIndex: number, nextIndex: number) => void;
}

export const PaperExamCore: React.FC<PaperExamCoreProps> = ({
  items,
  workbench = false,
  answeredIds,
  markedIds,
  toolbarLeft,
  toolbarCenter,
  showToolbar = true,
  externalNavigator = false,
  overviewLabel,
  onSelectOverview,
  renderItem,
  renderHeader,
  styles,
  syncIndex,
  onActiveIndexChange,
}) => {
  const { t } = useTranslation("contest");

  const VIEW_MODES: { key: ExamViewMode; label: string; icon: typeof CenterToFit }[] = useMemo(() => [
    { key: "single", label: t("answering.modes.single"), icon: CenterToFit },
    { key: "all", label: t("answering.modes.all"), icon: ListBulleted },
  ], [t]);

  const [viewMode, setViewMode] = useState<ExamViewMode>("single");
  const [activeIndex, setActiveIndex] = useState(0);
  // In answering mode a deep link selects the initial question, but must not
  // keep overriding subsequent sidebar / previous / next navigation.
  const [workspaceSelection, setWorkspaceSelection] = useState({ request: syncIndex, index: syncIndex ?? 0 });
  const [allModeActiveIndex, setAllModeActiveIndex] = useState(0);
  const [navCollapsed, setNavCollapsed] = useState(false);
  const [slideDir, setSlideDir] = useState<"left" | "right">("right");
  const [animating, setAnimating] = useState(false);

  const questionAreaRef = useRef<HTMLDivElement>(null);
  const allContentRef = useRef<HTMLDivElement>(null);
  const prevIndexRef = useRef<number | null>(null);
  const maxIndex = items.length > 0 ? items.length - 1 : 0;
  const isSyncIndexActive = syncIndex != null && syncIndex >= 0 && syncIndex < items.length;
  const effectiveViewMode = workbench || isSyncIndexActive ? "single" : viewMode;
  if (workbench && workspaceSelection.request !== syncIndex) {
    setWorkspaceSelection({ request: syncIndex, index: isSyncIndexActive ? syncIndex : workspaceSelection.index });
  }
  const effectiveActiveIndex = workbench
    ? Math.max(0, Math.min(workspaceSelection.index, maxIndex))
    : isSyncIndexActive ? syncIndex : Math.min(activeIndex, maxIndex);
  const effectiveAllModeActiveIndex = Math.min(allModeActiveIndex, maxIndex);

  const clampIndex = useCallback(
    (index: number) => {
      if (items.length === 0) return 0;
      return Math.min(Math.max(index, 0), items.length - 1);
    },
    [items.length],
  );

  const handleSetActiveIndex = useCallback((newIndex: number | ((prev: number) => number)) => {
    if (workbench) {
      setWorkspaceSelection(prev => ({ ...prev, index: clampIndex(typeof newIndex === "function" ? newIndex(prev.index) : newIndex) }));
      return;
    }
    setActiveIndex((prev) => {
      const current = clampIndex(prev);
      const requested = typeof newIndex === "function" ? newIndex(current) : newIndex;
      return clampIndex(requested);
    });
  }, [clampIndex, workbench]);

  // Fire side effects (animation + callback) after activeIndex commits
  useEffect(() => {
    const prev = prevIndexRef.current;
    if (prev !== null && prev !== effectiveActiveIndex) {
      setSlideDir(effectiveActiveIndex > prev ? "right" : "left");
      setAnimating(true);
      onActiveIndexChange?.(prev, effectiveActiveIndex);
    }
    prevIndexRef.current = effectiveActiveIndex;
  }, [effectiveActiveIndex, onActiveIndexChange]);

  useEffect(() => {
    if (!animating) return;
    const t = setTimeout(() => setAnimating(false), 350);
    return () => clearTimeout(t);
  }, [animating]);

  useEffect(() => {
    questionAreaRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [effectiveActiveIndex]);

  useEffect(() => {
    if (effectiveViewMode !== "all") return;
    const container = allContentRef.current;
    if (!container) return;

    const onScroll = () => {
      const containerRect = container.getBoundingClientRect();
      const centerY = containerRect.top + containerRect.height / 2;
      let closestIdx = 0;
      let closestDist = Infinity;

      container.querySelectorAll<HTMLElement>("[data-index]").forEach((el) => {
        const idx = Number(el.dataset.index);
        if (!Number.isInteger(idx)) return;
        const rect = el.getBoundingClientRect();
        const dist = Math.abs(rect.top + rect.height / 2 - centerY);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = idx;
        }
      });

      setAllModeActiveIndex(closestIdx);
    };

    container.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => container.removeEventListener("scroll", onScroll);
  }, [effectiveViewMode, items.length]);

  const singleScrollVisible = useScrollDirection(questionAreaRef);
  const allScrollVisible = useScrollDirection(allContentRef);
  const toolbarVisible = effectiveViewMode === "single" ? singleScrollVisible : allScrollVisible;

  const handleScrollToItem = useCallback((index: number) => {
    const el = allContentRef.current?.querySelector<HTMLElement>(
      `[data-index="${index}"]`,
    );
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, []);

  const navigatorState = useMemo(
    () =>
      externalNavigator
        ? {
            items,
            activeIndex:
              effectiveViewMode === "single"
                ? effectiveActiveIndex
                : effectiveAllModeActiveIndex,
            answeredIds,
            markedIds,
            overviewLabel,
            onSelect:
              effectiveViewMode === "single"
                ? handleSetActiveIndex
                : handleScrollToItem,
            onSelectOverview,
          }
        : null,
    [
      answeredIds,
      effectiveActiveIndex,
      effectiveAllModeActiveIndex,
      effectiveViewMode,
      externalNavigator,
      handleScrollToItem,
      handleSetActiveIndex,
      items,
      markedIds,
      onSelectOverview,
      overviewLabel,
    ],
  );
  useRegisterContestRuntimeNavigator(navigatorState);

  const renderSingleMode = () => {
    const item = items[effectiveActiveIndex];
    if (!item) return null;
    const isLast = effectiveActiveIndex === items.length - 1;
    const slideClass = animating
      ? slideDir === "right"
        ? styles.slideInRight
        : styles.slideInLeft
      : "";

    const navigation = workbench ? (
      <QuestionStepper
        index={effectiveActiveIndex}
        total={items.length}
        onChange={(next) => handleSetActiveIndex(() => next)}
        previousLabel={t("answering.navigation.prevQuestion")}
        nextLabel={t("answering.navigation.nextQuestion")}
      />
    ) : (
        <div className={styles.navButtons}>
          <Button
            kind="ghost"
            renderIcon={ArrowLeft}
            disabled={effectiveActiveIndex === 0}
            onClick={() => handleSetActiveIndex((i) => i - 1)}
          >
            {t("answering.navigation.prevQuestion")}
          </Button>
          <span className={styles.navInfo}>
            {effectiveActiveIndex + 1} / {items.length}
          </span>
          <Button
            kind="ghost"
            renderIcon={ArrowRight}
            disabled={isLast}
            onClick={() => handleSetActiveIndex((i) => i + 1)}
          >
            {t("answering.navigation.nextQuestion")}
          </Button>
        </div>
    );
    if (workbench) {
      return <div className={styles.singleContent}>
        {renderItem(item, effectiveActiveIndex, "single", renderHeader ? undefined : navigation)}
      </div>;
    }
    return (
      <div className={styles.singleContent}>
        <div className={styles.questionArea} ref={questionAreaRef}>
          <div className={`${styles.questionInner} ${slideClass}`} key={effectiveActiveIndex}>
            {renderItem(item, effectiveActiveIndex, "single")}
          </div>
        </div>
        {navigation}
      </div>
    );
  };

  const renderAllMode = () => (
    <div className={styles.allContent} ref={allContentRef}>
      <div className={styles.allSpacer} />
      {items.map((item, index) => {
        const dimClass = index !== effectiveAllModeActiveIndex ? styles.allItemDimmed : "";
        return (
          <div
            key={item.data.id}
            data-index={index}
            className={`${styles.allItem} ${dimClass}`}
          >
            {renderItem(item, index, "all")}
          </div>
        );
      })}
      <div className={styles.allSpacer} />
    </div>
  );

  return (
    <div className={styles.container} data-external-navigator={externalNavigator}>
      {renderHeader && items[effectiveActiveIndex] && renderHeader(items[effectiveActiveIndex], effectiveActiveIndex, handleSetActiveIndex)}
      {showToolbar && (
        <div className={`${styles.toolbar} ${toolbarVisible ? "" : styles.toolbarHidden}`}>
          <div className={styles.toolbarLeft}>{toolbarLeft}</div>
          <div className={styles.toolbarCenter}>{toolbarCenter}</div>
        </div>
      )}

      {!workbench && <div className={styles.modeSwitcher}>
        {VIEW_MODES.map((m) => (
          <Tooltip key={m.key} label={m.label} align="left" autoAlign>
                  <button
                    type="button"
              className={`${styles.modeBtn} ${effectiveViewMode === m.key ? styles.modeBtnActive : ""}`}
              onClick={() => setViewMode(m.key)}
              aria-label={m.label}
            >
              <m.icon size={16} />
            </button>
          </Tooltip>
        ))}
      </div>}

      <div className={styles.body}>
        {!externalNavigator && (
          <div className={`${styles.navWrapper} ${navCollapsed ? styles.navWrapperCollapsed : ""}`}>
            <ExamNavigator
              items={items}
              activeIndex={effectiveViewMode === "single" ? effectiveActiveIndex : effectiveAllModeActiveIndex}
              answeredIds={answeredIds}
              markedIds={markedIds}
              collapsed={navCollapsed}
              overviewLabel={overviewLabel}
              onSelectOverview={onSelectOverview}
              onToggleCollapse={() => setNavCollapsed((collapsed) => !collapsed)}
              onSelect={effectiveViewMode === "single" ? handleSetActiveIndex : handleScrollToItem}
            />
          </div>
        )}

        {effectiveViewMode === "single" ? renderSingleMode() : renderAllMode()}
      </div>
    </div>
  );
};

export default PaperExamCore;
