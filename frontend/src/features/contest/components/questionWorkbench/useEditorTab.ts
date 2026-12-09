import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { isQuestionEditorTabId, type QuestionEditorTabId } from "./questionEditorTabs";

const PARAM = "edit_tab";

/**
 * The open editor tab lives in the URL so it survives moving between
 * questions. A question without the requested tab shows "content" but leaves
 * the request in place for the next question that has it.
 */
export function useEditorTab(
  available: QuestionEditorTabId[],
): [QuestionEditorTabId, (tab: QuestionEditorTabId) => void] {
  const [params, setParams] = useSearchParams();
  const requested = params.get(PARAM);
  const tab =
    isQuestionEditorTabId(requested) && available.includes(requested) ? requested : "content";
  const setTab = useCallback(
    (next: QuestionEditorTabId) =>
      setParams(
        (prev) => {
          const query = new URLSearchParams(prev);
          query.set(PARAM, next);
          return query;
        },
        { replace: true },
      ),
    [setParams],
  );
  return [tab, setTab];
}
