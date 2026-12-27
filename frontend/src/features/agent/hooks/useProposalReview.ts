import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCopilot } from "@copilot";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import type { QuestionFormState } from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import type { ExistingGradesAction } from "@/features/contest/components/admin/examEditor/lockedQuestionSaveImpact";
import { buildPaperQuestionLabels } from "@/features/contest/domain/paperQuestionLabels";
import { useToast } from "@/shared/contexts";
import { useAgentSession } from "../contexts/agentSession";
import { countDecisions, finishedExamWrites, type SentDecision } from "../domain/decisionResults";
import {
  createDraft,
  proposalError,
  readPendingRequest,
  toggleSkipped,
  type PendingRequest,
  type Proposal,
  type ProposalBlock,
  type ProposalDraft,
  type ProposalError,
} from "../domain/proposals";
import { answerCard, buildDecisions, isMessageTooLong } from "../domain/reviewDecisions";
import { isRunActive } from "../domain/runActivity";
import { useAgentRun } from "./useAgentRun";
import { useDecisionSubmit, type Pause } from "./useDecisionSubmit";
import type { Workspace } from "./useWorkspace";
import { loadExam, type ReadExam, type WorkspacePaper } from "./useWorkspacePaper";

/** What the review needs from the workspace around it. */
export type ReviewHost = Pick<Workspace, "isEditing" | "saveEdits" | "refresh">;

export interface ProposalReviewState {
  /** What waits for the teacher right now; null while nothing does. */
  pending: PendingRequest | null;
  restored?: boolean;
  drafts: Record<string, ProposalDraft>;
  /** Decisions are being checked or sent: nothing can be decided or changed. */
  submitting: boolean;
  setForm(key: string, update: (prev: QuestionFormState) => QuestionFormState): void;
  toggleBlock(key: string, block: ProposalBlock): void;
  setGradesAction(key: string, action: ExistingGradesAction): void;
  /** The last decision submits the whole batch. */
  decide(key: string, verdict: "apply" | "decline"): Promise<void>;
  /** Applies what is still undecided. */
  applyAll(): Promise<void>;
  /** Sends the decisions once more when none is left to make, but they were refused. */
  resend(): Promise<void>;
  /**
   * Declines what is still undecided with this comment. When no decision could
   * carry the comment, nothing is sent at all. Hands it back when it did not go out.
   */
  reply(message: string): Promise<{ undeliveredMessage: string | null }>;

  /** The changes under review; none until their questions have been read. */
  proposals: readonly Proposal[];
  /** The stored questions the drafts were built on, by proposal. */
  originals: Record<string, ExamQuestion | null>;
  /** What keeps a change from being applied, by proposal. */
  errors: Record<string, ProposalError | null>;
  /** The changes were sent and are being written; they stay on screen until then. */
  applying: boolean;
  /** The review has not started because of what the teacher is editing. */
  isBlocked: boolean;
  /** Starts the review now, also when the teacher was typing. */
  begin(): Promise<void>;
  /** One answer for a request that only the confirmation card can show. */
  decideCard(verdict: "approve" | "reject"): Promise<void>;
  /** Nobody can tell which pause this request belongs to, not even after a reload. */
  isUnidentified: boolean;
  sent: readonly SentDecision[];
}

export interface Review {
  key: string;
  pause: Pause;
  contestId: string;
  proposals: Proposal[];
  drafts: Record<string, ProposalDraft>;
  originals: Record<string, ExamQuestion | null>;
  /** Set once the decisions were sent: how many writes there were by then, and how many finish the round. */
  writes: { before: number; done: number } | null;
}

const NO_HOST: ReviewHost = {
  isEditing: () => false,
  saveEdits: async () => {},
  refresh: async () => {},
};

const questionIdsOf = (proposals: readonly Proposal[]) =>
  proposals.flatMap(({ questionId }) => (questionId === null ? [] : [questionId]));

const errorOf = ({ drafts, originals }: Review, proposal: Proposal, answered: boolean) =>
  proposalError(proposal, drafts[proposal.key], originals[proposal.key], answered);

const originalOf = ({ questionId }: Proposal, questions: readonly ExamQuestion[]) =>
  questions.find(({ id }) => id === questionId) ?? null;

/**
 * The teacher's review of what the agent wants to change. What is sent is what
 * the forms show: before that, the questions are compared with the ones the
 * forms were built on, and nothing goes out if one of them has changed.
 */
export function useProposalReview(paper: WorkspacePaper, host: ReviewHost = NO_HOST): ProposalReviewState {
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const { hold, pauses, reopen, reviewMemory } = useAgentSession();
  const { activeSession } = useCopilot();
  const run = useAgentRun();
  const { submit, sent } = useDecisionSubmit();

  const waiting = run.status === "awaiting-approval" ? run : null;
  const runId = waiting?.run.id ?? null;
  const request = waiting?.request ?? null;
  const pauseSequence = request?.pauseSequence;
  const pause = useMemo<Pause | null>(
    () => (runId === null || request === null || pauseSequence === undefined ? null : { runId, pauseSequence, request }),
    [pauseSequence, request, runId],
  );
  const pauseKey = pause && `${pause.runId}:${pause.pauseSequence}`;
  const pending = useMemo(() => pause && readPendingRequest(pause.request), [pause]);

  const [stored, setStored] = useState<Review | null>(null);
  /** The same, for steps that follow each other without a render. */
  const storedRef = useRef(stored);
  const update = (next: Review | null) => {
    // A task switch keeps only this pause's edits. The normal submit path
    // rechecks the originals before it can apply anything.
    if (reviewMemory) reviewMemory.current = next?.writes === null ? next : null;
    storedRef.current = next;
    setStored(next);
  };
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const [blockedKey, setBlockedKey] = useState<string | null>(null);

  const reply = activeSession.data?.messages.at(-1);
  const finishedWrites = reply?.role === "assistant" ? finishedExamWrites(reply).length : 0;
  const latest = { pause, pauseKey, pending, paper, host, finishedWrites };
  const latestRef = useRef(latest);
  useLayoutEffect(() => {
    latestRef.current = latest;
  });

  // The run moved on without this page, or was stopped: there is nothing left to decide.
  const isOver = stored !== null && !submitting && stored.writes === null && stored.key !== pauseKey;
  const review = isOver ? null : stored;

  /** By the questions that were just read: another exam can be open by now, or none. */
  const namesOf = (proposals: readonly Proposal[], questions: readonly ExamQuestion[]) => {
    const labels = buildPaperQuestionLabels([...questions]);
    return proposals
      .map(({ kind, questionId }) => {
        if (kind === "create") return t("review.newQuestion");
        const label = questionId === null ? undefined : labels.get(questionId)?.label;
        return label === undefined ? t("review.missingQuestion") : t("workspace.question", { label });
      })
      .join(t("decision.separator"));
  };

  // --- Starting ---

  const start = async (isAsked: boolean) => {
    const { pauseKey, pause, pending, paper, host } = latestRef.current;
    if (!pause || !pauseKey || pending?.kind !== "workspace") return;
    if (startingRef.current || storedRef.current?.key === pauseKey) return;
    if (paper.status !== "ready" || paper.contest?.id !== pending.contestId) return;
    const { contestId, proposals } = pending;
    const questionIds = questionIdsOf(proposals);
    // The forms take the place of the editor; that must not happen under the teacher's hands.
    const isInTheWay = () => !isAsked && latestRef.current.host.isEditing(questionIds);
    if (isInTheWay()) return setBlockedKey(pauseKey);
    startingRef.current = true;
    setStarting(true);
    try {
      await host.saveEdits(questionIds, isAsked);
      const { questions } = await paper.reload();
      const now = latestRef.current;
      if (now.pauseKey !== pauseKey || now.paper.contest?.id !== contestId) return;
      if (isInTheWay()) return setBlockedKey(pauseKey);
      const saved = reviewMemory?.current;
      if (saved?.key === pauseKey && saved.contestId === contestId) {
        update({ ...saved, pause, proposals });
        setBlockedKey(null);
        return;
      }
      const originals = Object.fromEntries(
        proposals.map((proposal) => [proposal.key, originalOf(proposal, questions)]),
      );
      const drafts = Object.fromEntries(
        proposals.map((proposal) => [proposal.key, createDraft(proposal, originals[proposal.key])]),
      );
      update({ key: pauseKey, pause, contestId, proposals, drafts, originals, writes: null });
      setBlockedKey(null);
    } catch (reason) {
      setBlockedKey(pauseKey);
      if (isAsked) {
        showToast({ kind: "error", title: t("review.notStarted"), subtitle: (reason as Error).message });
      }
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  const canStart =
    pending?.kind === "workspace" &&
    paper.status === "ready" &&
    paper.contest?.id === pending.contestId &&
    review === null &&
    blockedKey !== pauseKey &&
    !starting;
  const startRef = useRef(start);
  useLayoutEffect(() => {
    startRef.current = start;
  });
  useEffect(() => {
    if (canStart) void startRef.current(false);
  }, [canStart, pauseKey]);

  // A decision needs the pause it belongs to. The last event of the run is no
  // substitute: it can be a newer pause that nobody has seen.
  const unidentifiedRunId = pause === null ? runId : null;
  useEffect(() => {
    if (unidentifiedRunId !== null && pauses.mayReload(unidentifiedRunId)) reopen();
  }, [pauses, reopen, unidentifiedRunId]);

  // --- Changing ---

  const openReview = () => {
    const current = storedRef.current;
    return current && !submittingRef.current && current.writes === null && current.key === latestRef.current.pauseKey
      ? current
      : null;
  };

  /** A change that is edited after its decision has to be decided again. */
  const change = (key: string, edit: (draft: ProposalDraft, original: ExamQuestion | null) => ProposalDraft) => {
    const current = openReview();
    const draft = current?.drafts[key];
    if (!current || !draft) return;
    const next = { ...edit(draft, current.originals[key]), verdict: null };
    update({ ...current, drafts: { ...current.drafts, [key]: next } });
  };

  // --- Sending ---

  /** Only one submission at a time; the page stays in place until it is known how that went. */
  const exclusively = async <Result,>(work: () => Promise<Result>, otherwise: Result): Promise<Result> => {
    if (submittingRef.current) return otherwise;
    submittingRef.current = true;
    setSubmitting(true);
    const release = hold();
    try {
      return await work();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      release();
    }
  };

  /** The exam as it is now, also when the teacher has closed it. */
  const readExam = async (contestId: string): Promise<ReadExam> => {
    const { paper } = latestRef.current;
    if (paper.contest?.id === contestId) return paper.reload();
    const { contest, questions } = await loadExam(contestId);
    return { questions, answered: contest.hasExamAttempts ?? false };
  };

  const askAgain = (current: Review, proposals: readonly Proposal[], questions: readonly ExamQuestion[]) => {
    const originals = { ...current.originals };
    const drafts = { ...current.drafts };
    for (const proposal of proposals) {
      originals[proposal.key] = originalOf(proposal, questions);
      drafts[proposal.key] = createDraft(proposal, originals[proposal.key]);
    }
    update({ ...current, originals, drafts });
  };

  /** Without its comment, the decisions are not what the teacher has just said. */
  const refuse = (comment: string, reason = isMessageTooLong(comment) ? "messageTooLong" : "undecided") => {
    showToast({ kind: "error", title: t("problem.notSent"), subtitle: t(`error.${reason}`) });
    return comment;
  };

  /** Resolves to the comment when it did not go out. */
  const send = async (current: Review, message: string | null): Promise<string | null> => {
    const { pause, contestId, proposals, drafts, originals } = current;
    const applied = proposals.filter(({ key }) => drafts[key].verdict === "apply");
    let answered = false;
    // Declining writes nothing, so it does not depend on the questions.
    if (applied.length > 0) {
      let questions: readonly ExamQuestion[];
      try {
        ({ questions, answered } = await readExam(contestId));
      } catch {
        showToast({ kind: "error", title: t("review.notSent") });
        return message;
      }
      const changed = applied.filter(
        (proposal) =>
          proposal.kind !== "create" &&
          originalOf(proposal, questions)?.updatedAt !== originals[proposal.key]?.updatedAt,
      );
      if (changed.length > 0) {
        askAgain(current, changed, questions);
        showToast({ kind: "warning", title: t("review.changed", { questions: namesOf(changed, questions) }) });
        return message;
      }
      const invalid = applied.flatMap((proposal) => {
        const error = errorOf(current, proposal, answered);
        return error ? [{ proposal, error }] : [];
      });
      if (invalid.length > 0) {
        const undecided = invalid.map(({ proposal: { key } }) => [key, { ...drafts[key], verdict: null }]);
        update({ ...current, drafts: { ...drafts, ...Object.fromEntries(undecided) } });
        showToast({
          kind: "warning",
          title: t("review.reason", {
            questions: namesOf([invalid[0].proposal], questions),
            reason: t(`error.${invalid[0].error}`),
          }),
        });
        return message;
      }
    }

    const { decisions, undeliveredMessage } = buildDecisions({
      request: pause.request,
      proposals,
      drafts,
      originals,
      answered,
      message: message ?? undefined,
    });
    if (undeliveredMessage !== null) {
      const isDecided = proposals.every(({ key }) => drafts[key].verdict !== null);
      return refuse(undeliveredMessage, isDecided && !isMessageTooLong(undeliveredMessage) ? "unsent" : undefined);
    }
    const before = latestRef.current.finishedWrites;
    if (!(await submit(pause, decisions, { counts: countDecisions(decisions, pause.request.actions) }))) return message;
    const writes = decisions.filter(({ type }) => type !== "reject").length;
    update(writes === 0 ? null : { ...current, writes: { before, done: before + writes } });
    return null;
  };

  const decideAll = async (current: Review, verdicts: Record<string, "apply" | "decline">) => {
    const drafts = { ...current.drafts };
    for (const [key, verdict] of Object.entries(verdicts)) drafts[key] = { ...drafts[key], verdict };
    const next = { ...current, drafts };
    update(next);
    if (current.proposals.some(({ key }) => drafts[key].verdict === null)) return;
    await exclusively(() => send(next, null), null);
  };

  const { answered } = paper;
  const errors = useMemo(
    () =>
      Object.fromEntries(
        review?.proposals.map((proposal) => [proposal.key, errorOf(review, proposal, answered)]) ?? [],
      ),
    [answered, review],
  );

  // --- After the changes were sent ---

  const isWorking = isRunActive(run) && run.status !== "awaiting-approval" && run.status !== "awaiting-answer";
  const writes = submitting ? null : (stored?.writes ?? null);
  const written = writes === null ? 0 : finishedWrites - writes.before;
  const isWritten = writes !== null && (finishedWrites >= writes.done || !isWorking);
  useEffect(() => {
    if (!isWritten && written === 0) return;
    const current = storedRef.current;
    void latestRef.current.host
      .refresh()
      // The exam is not shown any longer then, so no old question can be edited.
      .catch(() => undefined)
      .then(() => {
        // Only now: the editor that comes back must not start from the old question.
        if (isWritten && storedRef.current === current) {
          storedRef.current = null;
          setStored(null);
        }
      });
  }, [isWritten, written]);

  return {
    pending,
    restored: !!pauseKey && activeSession.data?.metadata?.restoredApproval === pauseKey,
    drafts: review?.drafts ?? {},
    submitting,
    setForm: (key, edit) => change(key, (draft) => ({ ...draft, form: edit(draft.form) })),
    toggleBlock: (key, block) =>
      change(key, (draft, original) => {
        const proposal = storedRef.current?.proposals.find((item) => item.key === key);
        return proposal && original ? toggleSkipped(draft, block, proposal, original) : draft;
      }),
    setGradesAction: (key, gradesAction) => change(key, (draft) => ({ ...draft, gradesAction })),
    decide: async (key, verdict) => {
      const current = openReview();
      const proposal = current?.proposals.find((item) => item.key === key);
      if (!current || !proposal) return;
      if (verdict === "apply" && errorOf(current, proposal, latestRef.current.paper.answered)) return;
      // Nothing was open: these came back from a submission, and only `resend` sends them again.
      if (current.proposals.every((item) => current.drafts[item.key].verdict !== null)) {
        update({ ...current, drafts: { ...current.drafts, [key]: { ...current.drafts[key], verdict } } });
        return;
      }
      await decideAll(current, { [key]: verdict });
    },
    applyAll: async () => {
      const current = openReview();
      if (!current) return;
      const undecided = current.proposals.filter(({ key }) => current.drafts[key].verdict === null);
      const { answered } = latestRef.current.paper;
      if (undecided.length === 0 || undecided.some((proposal) => errorOf(current, proposal, answered))) return;
      await decideAll(current, Object.fromEntries(undecided.map(({ key }) => [key, "apply" as const])));
    },
    resend: async () => {
      const current = openReview();
      if (current) await decideAll(current, {});
    },
    reply: async (message) => {
      // The comment is about what was on screen when it was sent. Something else
      // can wait by now, as the open question is saved in between.
      if (!pause || !pauseKey || !pending || latestRef.current.pauseKey !== pauseKey) {
        return { undeliveredMessage: refuse(message, "requestChanged") };
      }
      const undeliveredMessage = await exclusively(async () => {
        if (pending.kind === "card") {
          const { decisions, undeliveredMessage } = answerCard(pause.request, "reject", message);
          if (undeliveredMessage !== null) return refuse(undeliveredMessage);
          return (await submit(pause, decisions, { counts: countDecisions(decisions, pause.request.actions) })) ? null : message;
        }
        const { contestId, proposals } = pending;
        const undecided = Object.fromEntries(proposals.map((proposal) => [proposal.key, createDraft(proposal, null)]));
        const unread = { key: pauseKey, pause, contestId, proposals, drafts: undecided, originals: {}, writes: null };
        return send(storedRef.current?.key === pauseKey ? storedRef.current : unread, message);
      }, message);
      return { undeliveredMessage };
    },
    proposals: review?.proposals ?? [],
    originals: review?.originals ?? {},
    errors,
    applying: writes !== null,
    isBlocked: pauseKey !== null && blockedKey === pauseKey && review === null,
    begin: () => start(true),
    decideCard: async (verdict) => {
      const { pause, pending } = latestRef.current;
      if (!pause || pending?.kind !== "card") return;
      const { decisions, leftOut } = answerCard(pause.request, verdict);
      const counts = countDecisions(decisions, pause.request.actions, leftOut);
      await exclusively(() => submit(pause, decisions, { counts, leftOut }), false);
    },
    isUnidentified: unidentifiedRunId !== null,
    sent,
  };
}
