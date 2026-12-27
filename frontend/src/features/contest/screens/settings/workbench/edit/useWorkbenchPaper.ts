import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState
} from "react";
import { useDomainFilter } from "@/features/contest/components/assessmentDomains/useDomainFilter";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type {
    ExamPaper,
    ExamQuestion
} from "@/core/entities/contest.entity";
import {
    getExamPaper
} from "@/infrastructure/api/repositories";
import { useEditorImpactData } from "@/features/contest/components/admin/examEditor/hooks/useEditorImpactData";
import useToolbarSaveStatus from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import { useContest } from "@/features/contest/contexts";
import {
    getExamPublishIssueItems,
    type ExamPublishIssueItem,
} from "@/features/contest/domain/examPublishIssues";
import { useToast } from "@/shared/contexts/ToastContext";
import { useAppShellDrawer, useAppShellSecondaryDocked } from "@/shared/ui/kit";
import type { QuestionEditorTabId } from "@/features/contest/components/questionWorkbench/questionEditorTabs";
import { useConfirmModal } from "@/shared/ui/modal";
import { buildEditRailRows } from "./editRailModel";

export function useWorkbenchPaper(registerBeforeLeave?: (flush: (() => Promise<void>) | null) => void) {
  const { contest } = useContest();
  const contestId = contest?.id ?? "";
  const answered = contest?.hasExamAttempts ?? false;
  const { t } = useTranslation("contest");
  const railDocked = useAppShellSecondaryDocked();
  const drawer = useAppShellDrawer();
  const railTitle = t("examWorkspace.sidebar.compose", "題目編輯");
  const { showToast } = useToast();
  const [params, setParams] = useSearchParams();
  // A selection written after an awaited save must build on the URL as it is then, not as it was on click.
  const latestParams = useRef(params);
  useLayoutEffect(() => {
    latestParams.current = params;
  }, [params]);
  const [paper, setPaper] = useState<ExamPaper | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checksOpen, setChecksOpen] = useState(false);
  // `index` is where the item sits; a resolved item keeps the slot its
  // successor moved into, so the teacher stays put until choosing "next".
  const [review, setReview] = useState<{
    item: ExamPublishIssueItem;
    index: number;
    resolved: boolean;
  } | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  const applyPaper = useCallback((next: ExamPaper) => {
    setPaper(next);
    setReview((previous) => {
      if (!previous) return null;
      const items = getExamPublishIssueItems(next.questions);
      if (!items.length) return null;
      const index = items.findIndex(
        (item) =>
          item.questionId === previous.item.questionId &&
          item.kind === previous.item.kind,
      );
      return index >= 0
        ? { item: items[index], index, resolved: false }
        : {
            ...previous,
            index: Math.min(previous.index, items.length),
            resolved: true,
          };
    });
    return next;
  }, []);

  const [importOpen, setImportOpen] = useState(false);
  const [bankQuestion, setBankQuestion] = useState<ExamQuestion | null>(null);
  const { confirm, modalProps } = useConfirmModal();
  const { track, status: saveStatus } = useToolbarSaveStatus();
  const structuralBusy = useRef(false);

  const loadPaper = useCallback(async () => {
    const next = await getExamPaper(contestId);
    return applyPaper(next);
  }, [contestId, applyPaper]);

  useEffect(() => {
    let active = true;
    if (contestId) {
      getExamPaper(contestId)
        .then((next) => {
          if (active) applyPaper(next);
        })
        .catch((err) => {
          if (active) setError(String(err));
        });
    }
    return () => {
      active = false;
    };
  }, [contestId, contest?.expandQuestionNumbers, applyPaper]);

  const { getCounts, refresh: refreshImpact } = useEditorImpactData(answered ? contestId : undefined);

  const issues = useMemo(
    () => getExamPublishIssueItems(paper?.questions ?? []),
    [paper],
  );
  const rows = useMemo(
    () => (paper ? buildEditRailRows(paper, issues, t) : []),
    [paper, issues, t],
  );
  const selected = rows.some((row) => row.key === params.get("edit_item"))
    ? params.get("edit_item")
    : (rows[0]?.key ?? null);
  const selectedRow = rows.find((row) => row.key === selected);
  const selectedBlockId = selectedRow?.blockId;

  useEffect(() => {
    if (selected && params.get("edit_item") !== selected) {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.set("edit_item", selected);
          return next;
        },
        { replace: true },
      );
    }
  }, [selected, params, setParams]);

  const beforeLeave = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    registerBeforeLeave?.(async () => {
      await beforeLeave.current?.();
    });
    return () => registerBeforeLeave?.(null);
  }, [registerBeforeLeave]);

  const registerFlush = useCallback((flush: (() => Promise<void>) | null) => {
    beforeLeave.current = flush;
  }, []);

  const writeSelection = useCallback(
    (id: string, tab?: QuestionEditorTabId) => {
      setParams(
        () => {
          const next = new URLSearchParams(latestParams.current);
          next.set("edit_item", id);
          if (tab) next.set("edit_tab", tab);
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const select = useCallback(
    async (id: string, keepReview = false, tab?: QuestionEditorTabId) => {
      try {
        await beforeLeave.current?.();
        if (!keepReview) setReview(null);
        writeSelection(id, tab);
        return true;
      } catch {
        /* The save action reports the error; stay on the draft. */
        return false;
      }
    },
    [writeSelection],
  );

  const domainFilter = useDomainFilter(
    contestId,
    rows.flatMap(row => row.questionId ? [{ id: row.questionId, parent: row.kind === "child" ? row.blockId : undefined }] : []),
    selected,
    select,
  );
  const visibleRows = rows.filter(row => domainFilter.matches(row.key));

  useLayoutEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [selected]);

  const goIssue = async (item: ExamPublishIssueItem) => {
    // Every publish issue (prompt, options, choice answer) lives on the content tab.
    if (await select(item.questionId, true, "content")) {
      setReview({
        item,
        index: issues.findIndex(
          (candidate) =>
            candidate.questionId === item.questionId &&
            candidate.kind === item.kind,
        ),
        resolved: false,
      });
      setChecksOpen(false);
    }
  };

  return {
    contestId, answered, t, railDocked, drawer, railTitle, showToast, paper, error,
    setError, checksOpen, setChecksOpen, review, setReview, mainRef, applyPaper,
    importOpen, setImportOpen, bankQuestion, setBankQuestion, confirm, modalProps, track,
    saveStatus, structuralBusy, loadPaper, getCounts, refreshImpact, issues, rows,
    selected, selectedRow, selectedBlockId, beforeLeave, registerFlush, writeSelection,
    select, domainFilter, visibleRows, goIssue,
  };
}
