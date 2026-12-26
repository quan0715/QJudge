import { Search, SettingsAdjust as Filter } from "@popcornt/ui";
import { TextInput, Select } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import type { useWorkbenchRows } from "./useWorkbenchRows";
import type { RowSort, ScoreFilter, SourceFilter } from "./workbenchRowModel";
import styles from "./GradingWorkbench.module.scss";

type Props = { rows: ReturnType<typeof useWorkbenchRows>; objective: boolean };

export function WorkbenchQuickFilters({ rows, objective, ungradedCount }: Props & { ungradedCount: number }) {
  const { t } = useTranslation("contest");
  const { unitAppeals, appealedOnly, setAppealedOnly, sourceFilter, setSourceFilter,
    search, scoreFilter, sort, filtersOpen, setFiltersOpen } = rows;
  return (
    <>
      {(!objective || unitAppeals.count > 0) && (
        <div className={styles.quickFilters} role="group" aria-label={t("examWorkspace.grade.filters", "篩選")}>
          <button
            type="button"
            className={styles.quickFilterBtn}
            aria-pressed={!appealedOnly && sourceFilter === "all"}
            onClick={() => {
              setAppealedOnly(false);
              setSourceFilter("all");
            }}
          >
            {t("examWorkspace.grade.quickAll", "全部")}
          </button>
          {!objective && (
            <button
              type="button"
              className={styles.quickFilterBtn}
              aria-pressed={!appealedOnly && sourceFilter === "none"}
              disabled={ungradedCount === 0 && sourceFilter !== "none"}
              onClick={() => {
                setAppealedOnly(false);
                setSourceFilter((current) => (current === "none" ? "all" : "none"));
              }}
            >
              {t("examWorkspace.grade.quickUngraded", "未批改")}{" "}
              <span className={styles.quickFilterCount}>{ungradedCount}</span>
            </button>
          )}
          {unitAppeals.count > 0 && (
            <button
              type="button"
              className={styles.quickFilterBtn}
              aria-pressed={appealedOnly}
              onClick={() => setAppealedOnly((current) => !current)}
            >
              {t("examWorkspace.grade.quickAppealed", "有申訴")}{" "}
              <span className={styles.quickFilterCount}>{unitAppeals.count}</span>
            </button>
          )}
        </div>
      )}
      <button
        type="button"
        className={styles.filterIconBtn}
        aria-label={t("examWorkspace.grade.filters", "篩選")}
        aria-expanded={filtersOpen}
        data-active={Boolean(search || scoreFilter !== "all" || sourceFilter !== "all" || sort !== "seat" || appealedOnly) || undefined}
        onClick={() => setFiltersOpen((open) => !open)}
      >
        <Filter size={16} aria-hidden="true" />
      </button>
    </>
  );
}

export function WorkbenchFilters({ rows, objective, pendingCount, total }: Props & { pendingCount: number; total: number }) {
  const { t } = useTranslation("contest");
  const { search, setSearch, sourceFilter, setSourceFilter, scoreFilter, setScoreFilter, sort, setSort, displayedRows } = rows;
  const sourceOptions: SourceFilter[] = objective
    ? ["all", "auto", "manual"]
    : ["all", "none", "ai", "manual", ...(pendingCount ? (["suggestion"] as const) : [])];
  const sourceLabel: Record<SourceFilter, string> = {
    all: t("workbench.filterAll", "全部"),
    auto: t("workbench.filterAuto", "自動批改"),
    none: t("workbench.filterNone", "未批改"),
    ai: t("workbench.filterAi", "AI 給分"),
    manual: t("workbench.filterManual", "人工確認"),
    suggestion: t("workbench.filterSuggestion", "待審建議"),
    unanswered: t("workbench.noAnswer", "未作答"),
  };
  return (
    <div className={styles.filters}>
      <TextInput
        type="search"
        hideLabel
        icon={<Search size={16} aria-hidden />}
        label={t("workbench.search", "搜尋學生")}
        placeholder={t("workbench.search", "搜尋學生")}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <Select<ScoreFilter>
        id="workbench-score-filter"
        label={t("workbench.scoreFilter", "分數")}
        value={scoreFilter}
        onChange={setScoreFilter}
        options={[
          { value: "all", label: t("workbench.filterAll", "全部") },
          { value: "zero", label: t("workbench.filterZero", "0 分") },
          { value: "partial", label: t("workbench.filterPartial", "部分給分") },
          { value: "full", label: t("workbench.filterFull", "滿分") },
        ]}
      />
      <Select<SourceFilter>
        id="workbench-source-filter"
        label={t("workbench.sourceFilter", "來源")}
        value={sourceFilter}
        onChange={setSourceFilter}
        options={sourceOptions.map((value) => ({ value, label: sourceLabel[value] }))}
      />
      <Select<RowSort>
        id="workbench-sort"
        label={t("workbench.sort", "排序")}
        value={sort}
        onChange={setSort}
        options={[
          { value: "seat", label: t("workbench.sortSeat", "學生順序") },
          { value: "asc", label: t("workbench.sortAsc", "分數低到高") },
          { value: "desc", label: t("workbench.sortDesc", "分數高到低") },
        ]}
      />
      <span className={styles.count}>
        {t("workbench.count", "顯示 {{shown}} / {{total}} 份", {
          shown: displayedRows.length,
          total,
        })}
      </span>
    </div>
  );
}
