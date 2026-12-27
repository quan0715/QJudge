import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { CopilotSuggestion } from "@copilot";
import { IconButton, Notebook } from "@popcornt/ui";
import { StopFilled } from "@/shared/ui/kit/StudentIcons";
import { Add, ArrowRight, ArrowUpRight, Button, TextArea } from "@/shared/ui/kit";
import { useAgentDraft, useAgentInputFocus, useAgentSession } from "../../contexts/agentSession";
import { useArrivedComment } from "../../hooks/useArrivedComment";
import { useReturnedText } from "../../hooks/useReturnedText";
import { SETTLE_MS } from "../../hooks/usePanes";
import styles from "./Conversation.module.scss";

interface AgentComposerProps {
  welcome?: boolean;
  exam?: string;
  workbench?: "classroom" | "settings";
  question?: string;
  answered?: boolean;
  suggest: boolean;
  suggestions: readonly CopilotSuggestion[];
  reviewing: boolean;
  adjusting?: string;
  processing: boolean;
  sending: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  /** When the input last took the focus without the teacher going there. */
  movedAtRef: RefObject<number>;
  canSend: boolean;
  /** The draft is restored on failure unless the queue has taken it. `onQueued` is called as soon as it begins to wait. */
  onSend(text: string, onQueued: () => void): Promise<boolean>;
  /** A run is active, including when it waits for a review or an answer. */
  running: boolean;
  canStop: boolean;
  onStop(): void;
}

export function AgentComposer({
  welcome,
  exam,
  workbench,
  question,
  answered,
  suggest,
  suggestions,
  reviewing,
  adjusting,
  processing,
  sending,
  inputRef,
  movedAtRef,
  canSend,
  onSend,
  running,
  canStop,
  onStop,
}: AgentComposerProps) {
  const { t } = useTranslation("agent");
  const [draft, setDraft] = useAgentDraft();
  const { returned, unconfirmedRef } = useAgentSession();
  const [more, setMore] = useState(false);
  useArrivedComment();
  const inputFocusRef = useAgentInputFocus();
  const text = draft.trim();
  const ready = canSend && text !== "";
  // A follow-up can still be queued or sent back to a paused run.
  const showStop = running && !ready;

  // A reload replaces this input while someone may be typing in it. Handing the
  // focus over before the next paint loses neither keystrokes nor the cursor.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const focus = inputFocusRef.current;
    inputFocusRef.current = null;
    if (focus) {
      if (focus === "end") movedAtRef.current = performance.now();
      const end = input.value.length;
      const range = focus === "end" ? { start: end, end } : focus;
      input.focus();
      input.setSelectionRange(range.start, range.end);
    }
    return () => {
      if (document.activeElement !== input) return;
      inputFocusRef.current = { start: input.selectionStart, end: input.selectionEnd };
    };
  }, [inputFocusRef, inputRef, movedAtRef]);
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const returnedText = useReturnedText(inputRef, submitting);

  const submit = async () => {
    // A second press can still be meant for the decision that was here before.
    if (submittingRef.current || !ready || performance.now() - movedAtRef.current < SETTLE_MS) return;
    submittingRef.current = true;
    setSubmitting(true);
    setMore(false);
    setDraft("");
    let queued = false;
    let accepted = false;
    try {
      accepted = await onSend(text, () => {
        queued = true;
      });
    } finally {
      // The queue owns its own rollback. Other failures follow the draft across
      // pane changes and wait for any composition in the new text to finish.
      // On an ambiguous review response, use the exact submitted comment so
      // a reload can retract just that prefix if the server did receive it.
      if (!accepted && !queued) returned.add(unconfirmedRef.current ? text : draft);
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Safari ends the composition before this event; only the key code still tells.
    const composing = event.nativeEvent.isComposing || event.keyCode === 229;
    if (event.key !== "Enter" || event.shiftKey || composing) return;
    event.preventDefault();
    void submit();
  };

  const cursorRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const position = cursorRef.current;
    if (position === null) return;
    cursorRef.current = null;
    inputRef.current?.focus();
    inputRef.current?.setSelectionRange(position, position);
  }, [draft, inputRef]);

  const fill = (message: string, template = false) => {
    if (draft) return;
    const slot = template ? message.search(/[」”’]/) : -1;
    const cursor = slot < 0 ? message.length : slot;
    cursorRef.current = cursor;
    setMore(false);
    setDraft(message);
  };
  const prompts = () => {
    if (!suggest) return [];
    if (workbench === "classroom") {
      return [{ label: t("bench.create"), message: t("bench.createPrompt"), template: true }];
    }
    const author = { label: t("draftQuestions"), message: t("draftPrompt"), template: true };
    if (workbench === "settings") {
      return [
        { label: t("bench.schedule"), message: t("bench.schedulePrompt"), template: true },
        { label: t("bench.check"), message: t("bench.checkPrompt") },
      ];
    }
    // Keep the welcome compact. Extra examples live behind the existing +.
    const translation = more && exam && question
      ? [{ label: t("translateQuestion"), message: t("translatePrompt") }]
      : [];
    if (exam && answered) {
      return [
        ...(question ? [{ label: t("gradeQuestion"), message: t("gradePrompt") }] : []),
        { label: t("analyzeExam"), message: t("analyzePrompt") },
        ...translation,
      ];
    }
    return [
      ...(exam ? [author] : []),
      ...translation,
      { label: t(exam ? "examSuggestion" : "suggestion"), message: t(exam ? "examPrompt" : "prompt") },
    ];
  };
  const choices = suggestions.length ? suggestions : prompts();
  const showSuggestions = canSend && !draft && choices.length > 0;
  return (
    <>
      {(welcome || more) && showSuggestions && (
        <div className={styles.suggestions}>
          {choices.map((choice, i) => (
            <Button key={i} kind="ghost" className={styles.suggestion}
              onClick={() => fill(choice.message, "template" in choice && choice.template === true)}>
              {choice.label}
              <ArrowUpRight size={16} aria-hidden="true" />
            </Button>
          ))}
        </div>
      )}
      {more && exam && (
        <div className={styles.context}>
          <Notebook size={16} aria-hidden="true" />
          <span>{t(workbench === "classroom" ? "bench.room" : "workspace.name")}</span>
          <strong title={exam}>{exam}</strong>
          {question && <span>{question}</span>}
          {adjusting && canSend && !draft && (
            <Button size="sm" kind="ghost" className={styles.adjust}
              onClick={() => fill(t("adjustDraft", { name: adjusting }), true)}>
              {t("adjust")}
            </Button>
          )}
        </div>
      )}
      <form
        className={styles.composer}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {(exam || (!welcome && showSuggestions)) && (
          <IconButton type="button" kind="ghost" label={t("moreActions")}
            aria-expanded={more} onClick={() => setMore((open) => !open)}>
            <Add size={20} aria-hidden="true" />
          </IconButton>
        )}
        <TextArea
          ref={inputRef}
          className={styles.input}
          label={t("input")}
          hideLabel
          placeholder={t(reviewing ? "reviewPlaceholder" : processing ? "queuedPlaceholder" : "placeholder")}
          rows={1}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          {...returnedText.input}
        />
        <div className={styles.actions} {...returnedText.buttons}>
          {sending && <span role="status" className={styles.sending}>{t("preparing")}</span>}
          <IconButton
            type={showStop ? "button" : "submit"}
            kind="primary"
            label={t(showStop ? "stop" : "send")}
            aria-busy={sending || undefined}
            disabled={showStop ? !canStop : !ready}
            onClick={(event) => {
              if (!showStop) return;
              event.preventDefault();
              // A double-click on Send must not cancel the request it just started.
              if (event.detail <= 1) onStop();
            }}
          >
            {showStop ? (
              <StopFilled size={18} aria-hidden="true" />
            ) : (
              <ArrowRight className={styles.sendArrow} size={18} aria-hidden="true" />
            )}
          </IconButton>
        </div>
      </form>
    </>
  );
}
