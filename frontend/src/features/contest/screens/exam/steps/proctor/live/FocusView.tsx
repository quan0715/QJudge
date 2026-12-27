import { useEffect, useMemo, useRef, useState, type RefObject, type WheelEvent } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveState, LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";
import { studentNeighbours } from "../../../students/studentsModel";
import { FocusPanel } from "./FocusPanel";
import { LiveWindow } from "./LiveWindow";
import { pageOf, pageRows } from "./liveWorkbenchModel";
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
  size: number;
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

/** One student on the big window with their panel beside it, and everyone sharing a screen in a strip below. */
export function FocusView({ classroomId, contest, roster, participants, snapshot, transport, state, size, focusId, inExamWindow, onFocus, onBack, onOpenAnswers }: Props) {
  const { t } = useTranslation("contest");
  const [modalOpen, setModalOpen] = useState(false);
  const ids = useMemo(() => roster.map((participant) => String(participant.userId)), [roster]);
  // The strip lists everyone; only the thumbnails on screen stream (the focused student's page until the strip reports them).
  const stripRef = useRef<HTMLDivElement>(null);
  const page = useMemo(() => pageRows(ids, pageOf(ids, focusId, size), size), [ids, focusId, size]);
  const visible = useVisibleThumbs(stripRef, ids, page);
  const targets = useMemo(() => new Map(snapshot.targets.map((target) => [target.userId, target])), [snapshot.targets]);
  const focused = roster.find((row) => String(row.userId) === focusId)
    ?? participants.find((row) => String(row.userId) === focusId);
  const neighbours = studentNeighbours(ids, focusId);
  const subscribed = useMemo(() => [...new Set([...visible, focusId])], [visible, focusId]);
  const focusOnly = useMemo(() => [focusId], [focusId]);
  useLiveSubscription(transport, snapshot, subscribed, focusOnly);

  // Keep the focused student's thumbnail in view as J/K or the panel's arrows move along.
  useEffect(() => {
    const selected = stripRef.current?.querySelector('[aria-pressed="true"]');
    selected?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [focusId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A dialog over the view (the answers drawer, a confirmation) owns the keys.
      if (modalOpen || event.defaultPrevented || document.querySelector('[role="dialog"]')) return;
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
    <div ref={stripRef} className={styles.strip} role="group" aria-label={t("examWorkspace.proctor.live.strip")} onWheel={scrollSideways}>
      {roster.map((participant) => {
        const id = String(participant.userId);
        return <LiveWindow key={id} participant={participant} target={targets.get(id)} transport={transport} state={state}
          variant="thumb" selected={id === focusId} onOpen={onFocus} />;
      })}
    </div>
  </div>;
}

/** A vertical wheel moves the strip sideways, since it only scrolls that way. */
function scrollSideways(event: WheelEvent<HTMLDivElement>) {
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  event.currentTarget.scrollLeft += event.deltaY;
}

/** The ids of the strip's thumbnails currently on screen; `fallback` until the browser can tell. */
function useVisibleThumbs(stripRef: RefObject<HTMLDivElement | null>, ids: readonly string[], fallback: readonly string[]) {
  const [onScreen, setOnScreen] = useState<readonly string[] | null>(null);
  const key = ids.join(",");
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || typeof IntersectionObserver === "undefined") return;
    const order = key ? key.split(",") : [];
    const shown = new Set<string>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = order[[...strip.children].indexOf(entry.target)];
        if (!id) continue;
        if (entry.isIntersecting) shown.add(id);
        else shown.delete(id);
      }
      setOnScreen(order.filter((id) => shown.has(id)));
    }, { root: strip, rootMargin: "0px 200px" });
    [...strip.children].forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [stripRef, key]);
  return onScreen ?? fallback;
}
