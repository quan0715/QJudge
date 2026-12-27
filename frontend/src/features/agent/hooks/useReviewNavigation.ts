import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { QuestionField } from "../domain/findings";
import type { PendingRequest, Proposal } from "../domain/proposals";
import { isFocusLeft, SETTLE_MS } from "./usePanes";
import type { ProposalReviewState } from "./useProposalReview";
import type { Workspace } from "./useWorkspace";

/** One change of the review, as the teacher finds it. */
export interface ReviewItem {
  proposal: Proposal;
  /** Of the question, or a local one when the exam has no such question. */
  id: string;
  name: string;
  isListed: boolean;
}

/**
 * Where a decision led to; a new object each time. The button that made it is
 * gone or disabled by then, so the question takes the focus.
 */
export interface Landing {
  id: string;
}

export interface ReviewNavigation {
  review: ProposalReviewState;
  /** In the order of the strip; empty while the exam under review is not open. */
  items: readonly ReviewItem[];
  /** The change on screen, when there is one. */
  shown: ReviewItem | null;
  /** Goes to a question or, by its local id, to a change without one. */
  select(id: string, field?: QuestionField): void;
  /** Decides on the change on screen and goes on to the next undecided one. */
  decide(verdict: "apply" | "decline"): void;
  applyAll(): void;
  /** Sends the decisions once more after they were refused. */
  resend(): void;
  decideCard: ProposalReviewState["decideCard"];
  landing: Landing | null;
  /** The changes cannot be seen yet, and only the teacher can get there. */
  canBegin: boolean;
  begin(): void;
}

/**
 * Brings the teacher to what the agent wants to change. New questions have no
 * place in the address, so which of them is on screen is kept here. `showInput`
 * is where the teacher goes on once all decisions are sent.
 */
export function useReviewNavigation(
  workspace: Workspace,
  review: ProposalReviewState,
  showInput: () => void,
  explicitWorkbench: boolean,
): ReviewNavigation {
  const { t } = useTranslation("agent");
  const { examId, paper, labels, question } = workspace;
  const { pending, proposals } = review;
  const { questions } = paper;
  const questionId = question?.id ?? null;

  const isOpen = paper.status === "ready" && proposals.length > 0 && proposals[0].contestId === examId;
  const items = useMemo<ReviewItem[]>(() => {
    if (!isOpen) return [];
    const created = proposals.filter(({ kind }) => kind === "create");
    const place = ({ id, isListed }: ReviewItem) =>
      isListed ? questions.findIndex((question) => question.id === id) : questions.length;
    return proposals.map((proposal): ReviewItem => {
      const { key, kind } = proposal;
      const stored = questions.find(({ id }) => id === proposal.questionId);
      if (stored) {
        const name = t("workspace.question", { label: labels.get(stored.id) });
        return { proposal, id: stored.id, name, isListed: true };
      }
      const name =
        kind !== "create"
          ? t("review.missingQuestion")
          : created.length === 1
            ? t("review.newQuestion")
            : t("review.newQuestionNumber", { number: created.indexOf(proposal) + 1 });
      return { proposal, id: `proposal:${key}`, name, isListed: false };
    }).sort((left, right) => place(left) - place(right));
  }, [isOpen, labels, proposals, questions, t]);

  /** Holds for this review only, and until the teacher goes to another question. */
  const [selection, setSelection] = useState<{ proposals: readonly Proposal[]; id: string; questionId: string | null } | null>(null);
  const selectedId =
    selection?.proposals === proposals && selection.questionId === questionId ? selection.id : null;
  const shown =
    items.find(({ id, isListed }) => !isListed && id === selectedId) ??
    items.find(({ id }) => id === questionId) ??
    null;
  const selectUnlisted = (id: string) => setSelection({ proposals, id, questionId });

  const goTo = ({ id, isListed }: ReviewItem) =>
    workspace.showQuietly((select) => (isListed ? select(id) : selectUnlisted(id)));

  const latest = { show: workspace.show, examId, items, shown, goTo };
  const latestRef = useRef(latest);
  useLayoutEffect(() => {
    latestRef.current = latest;
  });

  // Once for each request: an exam that the teacher closes stays closed.
  const openedRef = useRef<PendingRequest | null>(null);
  useEffect(() => {
    if (pending?.kind !== "workspace" || openedRef.current === pending) return;
    openedRef.current = pending;
    // An old approval is still offered in the conversation, but a new proposal opens its paper.
    if (explicitWorkbench && review.restored) return;
    const { show, examId } = latestRef.current;
    if (examId !== pending.contestId) show(pending.contestId, pending.proposals[0].questionId);
  }, [explicitWorkbench, pending, review.restored]);

  const arrivedRef = useRef<readonly Proposal[] | null>(null);
  useEffect(() => {
    if (!isOpen || arrivedRef.current === proposals) return;
    arrivedRef.current = proposals;
    const { items, shown, goTo } = latestRef.current;
    if (shown === null) goTo(items[0]);
  }, [isOpen, proposals]);

  const select = (id: string, field?: QuestionField) => {
    if (items.some((item) => item.id === id && !item.isListed)) {
      workspace.goWithin(() => selectUnlisted(id));
      return;
    }
    setSelection(null);
    workspace.select(id, field);
  };

  // --- After a decision ---

  const [landing, setLanding] = useState<Landing | null>(null);
  const landedAtRef = useRef(-Infinity);
  const landOn = (id: string) => {
    landedAtRef.current = performance.now();
    setLanding({ id });
  };
  const shownId = shown?.id;
  useLayoutEffect(() => {
    if (landing !== null && landing.id === shownId) landedAtRef.current = performance.now();
  }, [landing, shownId]);

  const { drafts, errors, submitting, applying } = review;
  const isUndecided = ({ proposal }: ReviewItem) => drafts[proposal.key]?.verdict === null;
  const canDecide = () => !submitting && !applying && performance.now() - landedAtRef.current >= SETTLE_MS;

  // A submission that comes back can leave some to be decided again. Not after
  // a comment: then the teacher is in the conversation.
  // `pressedIn` had the focus at a press on the card: Safari does not focus the
  // button, but what is around it.
  const awaitedRef = useRef<{ pressedIn: Element | null } | null>(null);
  const comeBack = () => {
    // The question on screen can have changed as well.
    landedAtRef.current = performance.now();
    const next = items.find(isUndecided);
    const awaited = awaitedRef.current;
    awaitedRef.current = null;
    if (awaited && pending === null) {
      if (isFocusLeft() || document.activeElement === awaited.pressedIn) showInput();
      return;
    }
    if (!awaited || !shown || isUndecided(shown) || !next) return;
    workspace.showQuietly((selectListed) => {
      if (next.isListed) selectListed(next.id);
      else selectUnlisted(next.id);
      landOn(next.id);
    });
  };
  const comeBackRef = useRef(comeBack);
  useLayoutEffect(() => {
    comeBackRef.current = comeBack;
  });
  useEffect(() => {
    if (submitting) return () => comeBackRef.current();
  }, [submitting]);

  const contestId = pending?.kind === "workspace" ? pending.contestId : null;
  return {
    review,
    items,
    shown,
    select,
    decide: (verdict) => {
      if (!shown || !canDecide() || (verdict === "apply" && errors[shown.proposal.key])) return;
      const place = items.indexOf(shown);
      const next = [...items.slice(place + 1), ...items.slice(0, place)].find(isUndecided);
      // Changing a decision sends nothing.
      awaitedRef.current = !next && isUndecided(shown) ? { pressedIn: null } : null;
      void review.decide(shown.proposal.key, verdict);
      landOn((next ?? shown).id);
      if (next) select(next.id);
    },
    applyAll: () => {
      if (!shown || !canDecide()) return;
      awaitedRef.current = { pressedIn: null };
      void review.applyAll();
      landOn(shown.id);
    },
    resend: () => {
      if (!shown || !canDecide()) return;
      awaitedRef.current = { pressedIn: null };
      void review.resend();
      landOn(shown.id);
    },
    decideCard: (verdict) => {
      awaitedRef.current = { pressedIn: document.activeElement };
      return review.decideCard(verdict);
    },
    landing,
    canBegin: contestId !== null && (examId !== contestId || review.isBlocked),
    begin: () => {
      if (pending?.kind !== "workspace") return;
      if (examId === pending.contestId) {
        workspace.reveal();
        void review.begin();
      } else {
        workspace.open(pending.contestId, pending.proposals[0].questionId);
      }
    },
  };
}
