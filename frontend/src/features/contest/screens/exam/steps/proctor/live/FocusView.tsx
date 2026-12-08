import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveState, LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";
import { studentNeighbours } from "../../../students/studentsModel";
import { FocusPanel } from "./FocusPanel";
import { LiveWindow } from "./LiveWindow";
import { pageOf, pageRows, type GridSize } from "./liveWorkbenchModel";
import { useLiveSubscription } from "./useLiveTargets";
import styles from "./LiveWorkbench.module.scss";

type Props = {
  classroomId: string;
  contest: ContestDetail;
  /** Students sharing a screen, in grid order. */
  roster: ContestParticipant[];
  /** Everyone in the exam, so a student who stopped sharing can still be handled. */
  participants: ContestParticipant[];
  snapshot: LiveTargetSnapshot;
  transport: LiveTransport | null;
  state: LiveState;
  size: GridSize;
  focusId: string;
  /** The exam is running: keep refreshing and offer the in-exam actions. */
  inExamWindow: boolean;
  onFocus: (id: string) => void;
  onBack: () => void;
  onOpenAnswers: (id: string) => void;
};

function typing(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/** One student on the big window with their panel beside it, and the rest of their page in a strip below. */
export function FocusView({ classroomId, contest, roster, participants, snapshot, transport, state, size, focusId, inExamWindow, onFocus, onBack, onOpenAnswers }: Props) {
  const { t } = useTranslation("contest");
  const [modalOpen, setModalOpen] = useState(false);
  const ids = useMemo(() => roster.map((participant) => String(participant.userId)), [roster]);
  const strip = useMemo(() => pageRows(roster, pageOf(ids, focusId, size), size), [roster, ids, focusId, size]);
  const targets = useMemo(() => new Map(snapshot.targets.map((target) => [target.userId, target])), [snapshot.targets]);
  const focused = roster.find((row) => String(row.userId) === focusId)
    ?? participants.find((row) => String(row.userId) === focusId);
  const neighbours = studentNeighbours(ids, focusId);
  const subscribed = useMemo(() => [...new Set([...strip.map((row) => String(row.userId)), focusId])], [strip, focusId]);
  const focusOnly = useMemo(() => [focusId], [focusId]);
  useLiveSubscription(transport, snapshot, subscribed, focusOnly);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A dialog over the view (the answers drawer, a confirmation) owns the keys.
      if (modalOpen || document.querySelector('[role="dialog"]')) return;
      if (event.key === "Escape") { onBack(); return; }
      if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
      const next = event.key === "j" ? neighbours.next : event.key === "k" ? neighbours.previous : undefined;
      if (next) onFocus(next);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [modalOpen, neighbours.next, neighbours.previous, onBack, onFocus]);

  return <div className={styles.focusView}>
    <div className={styles.stage}>
      {focused && <LiveWindow participant={focused} target={targets.get(focusId)} transport={transport} state={state} variant="stage" />}
    </div>
    {focused && <FocusPanel classroomId={classroomId} contest={contest} participant={focused} neighbours={neighbours} live={inExamWindow}
      onFocus={onFocus} onBack={onBack} onOpenAnswers={() => onOpenAnswers(focusId)} onModalChange={setModalOpen} />}
    <div className={styles.strip} data-size={size} role="group" aria-label={t("examWorkspace.proctor.live.strip")}>
      {strip.map((participant) => {
        const id = String(participant.userId);
        return <LiveWindow key={id} participant={participant} target={targets.get(id)} transport={transport} state={state}
          variant="thumb" selected={id === focusId} onOpen={onFocus} />;
      })}
    </div>
  </div>;
}
