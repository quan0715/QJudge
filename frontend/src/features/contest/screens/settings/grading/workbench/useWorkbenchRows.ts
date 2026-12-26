import { useMemo, useState } from "react";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import { isAwaitingStaff, isOpenAppeal } from "@/features/contest/domain/gradeAppeals";
import {
  filterStudentRows, sortStudentRows, type WorkbenchStudentRow,
  type RowSort, type ScoreFilter, type SourceFilter,
} from "./workbenchRowModel";

function indexAppeals(appeals: GradeAppeal[], unitIds: Set<string>) {
  const byStudent = new Map<string, GradeAppeal>();
  let count = 0;
  let openCount = 0;
  const disputed = new Set<string>();
  for (const item of appeals) {
    if (!unitIds.has(item.question_id)) continue;
    count++;
    const id = String(item.student_id);
    if (isOpenAppeal(item)) {
      openCount++;
      disputed.add(id);
    }
    const previous = byStudent.get(id);
    if (!previous || (isAwaitingStaff(item) && !isAwaitingStaff(previous)) ||
        (isOpenAppeal(item) && !isOpenAppeal(previous))) {
      byStudent.set(id, item);
    }
  }
  return { byStudent, count, openCount, disputedCount: disputed.size };
}

export function useWorkbenchRows(allRows: WorkbenchStudentRow[], maxScore: number, appeals: GradeAppeal[], unitIds: Set<string>) {
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [scoreFilter, setScoreFilter] = useState<ScoreFilter>("all");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [appealedOnly, setAppealedOnly] = useState(false);
  const [sort, setSort] = useState<RowSort>("seat");
  const unitAppeals = useMemo(() => indexAppeals(appeals, unitIds), [appeals, unitIds]);
  const displayedRows = useMemo(() => {
    const rows = filterStudentRows(allRows, { score: scoreFilter, source: sourceFilter, search }, maxScore);
    return sortStudentRows(appealedOnly ? rows.filter(row => unitAppeals.byStudent.has(row.studentId)) : rows, sort);
  }, [allRows, scoreFilter, sourceFilter, search, maxScore, sort, appealedOnly, unitAppeals]);

  const resetUnitFilters = () => {
    setScoreFilter("all");
    setSourceFilter("all");
    setAppealedOnly(false);
  };
  return {
    displayedRows, unitAppeals, resetUnitFilters, search, setSearch, filtersOpen, setFiltersOpen,
    scoreFilter, setScoreFilter, sourceFilter, setSourceFilter, sort, setSort, appealedOnly, setAppealedOnly,
  };
}
