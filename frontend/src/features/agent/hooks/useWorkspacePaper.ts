import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ContestDetail, ExamPaperBlock, ExamQuestion, ExamQuestionGroup } from "@/core/entities/contest.entity";
import { getContest, getExamPaper } from "@/infrastructure/api/repositories";
import { useQuestionCarryover } from "../contexts/agentSession";

export interface WorkspacePaper {
  status: "loading" | "ready" | "unavailable";
  contest: ContestDetail | null;
  questions: ExamQuestion[];
  groups: ExamQuestionGroup[];
  blocks?: ExamPaperBlock[];
  /** Students have started, so an edit can touch their answers and grades. */
  answered: boolean;
  /** Changes when open editors have to start over from the stored questions. */
  revision: number;
  /**
   * Resolves to what the server returned, whichever exam is open by then.
   * Editors keep their text unless `replaceForms` is set.
   */
  reload(options?: { replaceForms?: boolean }): Promise<ReadExam>;
  /**
   * Reads the exam after somebody else wrote to it. Until that has worked, what
   * is here is out of date; when it fails, the exam is not shown any longer.
   * `keepForm` is the question whose editor goes on with its text.
   */
  refresh(options: { keepForm: string | null }): Promise<void>;
  /** Somebody else wrote to the exam since it was read, so this question must not be edited. */
  isOutdated(questionId: string): boolean;
  /** The same for a save, which cannot wait for a render and includes the kept form. */
  mustRead(): boolean;
  /** Puts a question in place as the server returned it from a save. */
  showSaved(question: ExamQuestion): void;
}

/** Both from the same moment. */
export interface ReadExam {
  questions: ExamQuestion[];
  answered: boolean;
}

type LoadedPaper = Pick<WorkspacePaper, "status" | "contest" | "questions" | "groups" | "blocks"> & {
  examId: string | null;
  /** Which request this is the answer to. */
  request: number;
};

/** What was asked for before request `since` is out of date. */
interface Outdated {
  examId: string | null;
  since: number;
  keepForm: string | null;
}

const NOTHING = { contest: null, questions: [], groups: [] };
const NOT_LOADED: LoadedPaper = { examId: null, request: 0, status: "loading", ...NOTHING };

export async function loadExam(examId: string) {
  const [contest, { questions, groups, blocks }] = await Promise.all([getContest(examId), getExamPaper(examId)]);
  // Without the right to edit, the server leaves the correct answers out.
  if (contest?.contestType !== "paper_exam" || !contest.permissions.canEditContest) {
    throw new Error("This exam cannot be opened");
  }
  return { contest, questions, groups, blocks };
}

export function useWorkspacePaper(examId: string | null): WorkspacePaper {
  const carryoverRef = useQuestionCarryover();
  const [loaded, setLoaded] = useState<LoadedPaper>(NOT_LOADED);
  const [outdated, setOutdated] = useState<Outdated | null>(null);
  const [revision, setRevision] = useState(0);
  const examIdRef = useRef(examId);
  const requestRef = useRef(0);
  const shownRequestRef = useRef(0);
  /** By exam: an editor that went away can still have something to save in the last one. */
  const readsRef = useRef(new Map<string, { since: number; latest: number }>());

  useLayoutEffect(() => {
    examIdRef.current = examId;
  }, [examId]);

  const readsOf = useCallback((id: string) => readsRef.current.get(id) ?? { since: 0, latest: 0 }, []);

  const reload = useCallback<WorkspacePaper["reload"]>(
    async ({ replaceForms = false } = {}) => {
      if (examId === null) return { questions: [], answered: false };
      requestRef.current += 1;
      const request = requestRef.current;
      try {
        const exam = await loadExam(examId);
        const isOpen = examIdRef.current === examId;
        if (!isOpen || request >= shownRequestRef.current) {
          const { since, latest } = readsOf(examId);
          readsRef.current.set(examId, { since, latest: Math.max(latest, request) });
          if (isOpen) {
            shownRequestRef.current = request;
            setLoaded({ examId, request, status: "ready", ...exam });
          }
        }
        if (isOpen && replaceForms) setRevision((current) => current + 1);
        return { questions: exam.questions, answered: exam.contest.hasExamAttempts ?? false };
      } catch (error) {
        const { since, latest } = readsOf(examId);
        // Otherwise what is shown still counts, or a newer request is about to tell.
        if (examIdRef.current === examId && latest < since && request >= Math.max(since, shownRequestRef.current)) {
          // An older answer that is still on its way would bring the old questions back.
          shownRequestRef.current = request;
          setLoaded({ examId, request, status: "unavailable", ...NOTHING });
        }
        throw error;
      }
    },
    [examId, readsOf],
  );

  /** Only a request that is made after this one counts. */
  const expire = useCallback(() => {
    const since = requestRef.current + 1;
    if (examId !== null) readsRef.current.set(examId, { ...readsOf(examId), since });
    return since;
  }, [examId, readsOf]);

  const refresh = useCallback<WorkspacePaper["refresh"]>(
    async ({ keepForm }) => {
      if (examId === null) return;
      setOutdated({ examId, since: expire(), keepForm });
      await reload({ replaceForms: keepForm === null });
    },
    [examId, expire, reload],
  );

  const mustRead = useCallback(() => {
    if (examId === null) return false;
    const { since, latest } = readsOf(examId);
    return latest < since;
  }, [examId, readsOf]);

  const showSaved = useCallback(
    (question: ExamQuestion) => {
      if (examIdRef.current !== examId) return;
      // A paper asked for before this save would bring the old question back.
      requestRef.current += 1;
      shownRequestRef.current = requestRef.current;
      setLoaded((current) => ({
        ...current,
        questions: current.questions.map((item) => (item.id === question.id ? question : item)),
      }));
    },
    [examId],
  );

  useEffect(() => {
    let active = true;
    void carryoverRef.current.settled
      .then(() => {
        if (!active) return;
        expire();
        return reload();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      // Nobody follows an exam that is closed, so it must not come back as it was.
      setLoaded(NOT_LOADED);
    };
  }, [carryoverRef, expire, reload]);

  return useMemo(() => {
    const { status, contest, questions, groups, blocks, request } = loaded.examId === examId ? loaded : NOT_LOADED;
    const answered = contest?.hasExamAttempts ?? false;
    const isOutdated = (questionId: string) =>
      outdated !== null &&
      outdated.examId === examId &&
      request < outdated.since &&
      outdated.keepForm !== questionId;
    return { status, contest, questions, groups, blocks, answered, revision, reload, refresh, isOutdated, mustRead, showSaved };
  }, [examId, loaded, mustRead, outdated, refresh, reload, revision, showSaved]);
}
