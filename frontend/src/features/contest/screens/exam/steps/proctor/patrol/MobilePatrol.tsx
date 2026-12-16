import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Close, Renew, Search } from "@popcornt/ui";
import { Grid, List, Scan } from "@carbon/icons-react";
import type { ContestDetail, ContestParticipant as Person } from "@/core/entities/contest.entity";
import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import { getSeatPlan } from "@/infrastructure/api/repositories";
import { revokePatrol } from "@/infrastructure/api/repositories/attendance.repository";
import { Button, StatusIndicator, TextInput } from "@/shared/ui/kit";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { useToast } from "@/shared/contexts/ToastContext";
import { useContestAdmin } from "@/features/contest/contexts";
import { ConfirmAttendance } from "@/features/contest/components/participants/ConfirmAttendance";
import { getParticipantDisplayName as name } from "@/features/contest/domain/participantRoster";
import { PatrolSeats } from "./PatrolSeats";
import { PatrolCapture, PatrolExtras, SavedPatrolRecord } from "./PatrolExtras";
import { useCameraStream } from "@/features/contest/screens/attendance/hooks/useCameraStream";
import { PatrolCamera } from "./PatrolCamera";
import s from "./Patrol.module.scss";

type Page = "home" | "seats" | "list" | "scan";
type Filter = "all" | "waiting" | "done";
const confirmed = (p: Person) => p.checkInState === "confirmed";
const clock = (value: string) => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

function Identity({ person, seat, contest, close, stream }: {
  stream: MediaStream | null; person: Person; seat?: string; contest: ContestDetail; close(): void;
}) {
  const { t } = useTranslation("contest");
  const { refreshParticipants } = useContestAdmin();
  const { showToast } = useToast();
  const [photo, setPhoto] = useState<Blob>();
  const [note, setNote] = useState("");
  const [taking, setTaking] = useState(false);
  const [undo, setUndo] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const done = confirmed(person);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  async function revoke() {
    if (!person.patrolEventId || busy) return;
    setBusy(true);
    try {
      await revokePatrol(contest.id, person.userId, person.patrolEventId);
      showToast({ kind: "success", title: t("patrol.revoked"), subtitle: name(person) });
    } catch {
      showToast({ kind: "error", title: t("rollCall.failed") });
    } finally {
      close();
      await refreshParticipants();
    }
  }
  function dismiss() {
    if (busy) return;
    if (taking) setTaking(false);
    else close();
  }
  return <dialog ref={dialog} className={s.sheet} aria-labelledby="patrol-title"
    onCancel={e => { e.preventDefault(); dismiss(); }}>
    <div className={s.bar}>
      <h2 id="patrol-title">{t(taking ? "patrol.photo" : undo ? "patrol.undoQuestion" : "patrol.verify")}</h2>
      <Button kind="ghost" aria-label={t("examWorkspace.students.close")} disabled={busy} onClick={dismiss}><Close size={22}/></Button>
    </div>
    <div className={s.identity}>
      {seat && <span>{seat}</span>}
      <div><strong>{name(person)}</strong><small>{person.username}</small></div>
    </div>
    {taking ? <PatrolCapture stream={stream} cancel={() => setTaking(false)}
      take={image => { setPhoto(image); setTaking(false); }}/> : <>
      <div className={s.details}>
        <dl>
          <div><dt>{t("patrol.exam")}</dt><dd>{contest.name}</dd></div>
          <div><dt>{t("patrol.attempt")}</dt><dd>{t(`examStatus.${person.examStatus}`)}</dd></div>
          <div><dt>{t("patrol.presence")}</dt><dd><StatusIndicator tone={done ? "success" : "neutral"}>{t(done ? "patrol.done" : "patrol.waiting")}</StatusIndicator></dd></div>
        </dl>
        {!done && <PatrolExtras photo={photo} note={note} change={setNote} busy={busy}
          remove={() => setPhoto(undefined)} open={() => setTaking(true)}/>}
        {done && !undo && person.hasPatrolRecord && person.patrolEventId &&
          <SavedPatrolRecord contestId={contest.id} userId={person.userId} eventId={person.patrolEventId}/>}
      </div>
      {!done ? <div className={s.confirm}>
        <ConfirmAttendance patrol student={person} contestId={contest.id} onDone={close}
          note={note} photo={photo} onBusy={setBusy}/>
      </div> :
        <div className={s.bar}>
          {person.patrolEventId && <Button kind={undo ? "danger" : "ghost"} disabled={busy} onClick={undo ? revoke : () => setUndo(true)}>{t(undo ? "patrol.revoke" : "patrol.undo")}</Button>}
          <Button kind="primary" onClick={undo ? () => setUndo(false) : close}>{t(undo ? "patrol.cancel" : "patrol.continue")}</Button>
        </div>}
    </>}
  </dialog>;
}

export function MobilePatrol({ contest, exit }: { contest: ContestDetail; exit(): void }) {
  const { t } = useTranslation("contest");
  const { participants, refreshParticipants, participantsStale } = useContestAdmin();
  const [grid, setGrid] = useState<SeatGrid>([]);
  const [failed, setFailed] = useState(false);
  const [reload, retry] = useState(0);
  const [page, setPage] = useState<Page>("home");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, search] = useState("");
  const [selected, select] = useState<string | null>(null);
  const body = useRef<HTMLElement>(null);
  const home = page === "home";
  const seat = page === "seats";
  const scan = page === "scan";
  const [cameraRetry, restart] = useState(0);
  const camera = useCameraStream({ active: scan, facingMode: "environment", retry: cameraRetry });
  useEffect(() => {
    if (!contest.seatingEnabled) return;
    let current = true;
    getSeatPlan(contest.id).then(plan => {
      if (!current) return;
      setFailed(false);
      setGrid(plan.grid);
    })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [contest.id, contest.seatingEnabled, reload, seat]);

  const seats = useMemo(() => {
    const map = new Map<string, string>();
    grid.forEach((row, r) => row.forEach((id, c) => {
      if (id) map.set(String(id), `${r + 1}-${c + 1}`);
    }));
    return map;
  }, [grid]);
  const roster = useMemo(() => {
    const byId = new Map(participants.map(p => [String(p.userId), p]));
    const ordered: Person[] = [];
    for (const id of seats.keys()) {
      const person = byId.get(id);
      if (person) ordered.push(person);
      byId.delete(id);
    }
    return [...ordered, ...byId.values()];
  }, [participants, seats]);
  const pending = roster.filter(p => !confirmed(p));
  const person = roster.find(p => String(p.userId) === selected);
  const place = (p: Person) => seats.get(String(p.userId));
  const visible = home ? pending : roster.filter(p =>
    (filter === "all" || confirmed(p) === (filter === "done")) &&
    [name(p), p.username, place(p)].some(value => value?.toLowerCase().includes(query.trim().toLowerCase())));
  function go(next: Page, f: Filter = "all") {
    select(null);
    setFilter(f);
    search("");
    setPage(next);
    if (body.current) body.current.scrollTop = 0;
  }
  const progress = <section className={home ? s.summary : s.short}>
    <div className={s.bar}><span>{t("patrol.done")} <b>{roster.length - pending.length}</b> / {roster.length}</span>
      <span>{t("patrol.waiting")} <strong>{pending.length}</strong></span></div>
    <progress value={roster.length - pending.length} max={roster.length || 1} aria-label={t("patrol.done")}/>
  </section>;
  return createPortal(<div className={s.patrol}>
    <header>
      {home ? <BrandLockup size={18}/> :
        <div><Button kind="ghost" onClick={() => go("home")} aria-label={t("patrol.home")}><ChevronLeft size={22}/></Button><h2>{t(`patrol.${page}`)}</h2></div>}
      <Button kind="ghost" onClick={exit}>{t("patrol.exit")}<ChevronRight/></Button>
    </header>
    {participantsStale && <Button onClick={() => void refreshParticipants()}><Renew/>{t("patrol.retry")}</Button>}
    <main ref={body} className={seat ? s.mapMain : undefined}>
      {home ? <>
        <section className={s.headline}><h1>{contest.name}</h1>
          {contest.startTime && contest.endTime && <div className={s.time}>{clock(contest.startTime)} – {clock(contest.endTime)}</div>}
          {progress}
        </section>
        <div className={s.listTitle}><h2>{t("patrol.pendingList")}</h2><Button kind="ghost" onClick={() => go("list", "waiting")}>{t("patrol.seeAll")}<ChevronRight/></Button></div>
      </> : progress}
      {page === "list" && <>
        <div className={s.search}><TextInput label={t("patrol.search")} type="search" hideLabel placeholder={t("patrol.search")} value={query} onChange={e => search(e.target.value)} icon={<Search size={20}/>}/></div>
        <div className={s.filters}>{(["all","waiting","done"] as const).map(f =>
          <Button kind="ghost" key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{t(`patrol.${f}`)}</Button>)}</div>
      </>}
      {seat ? failed ? <Button onClick={() => retry(n => n + 1)}>{t("patrol.retry")}</Button> :
        <PatrolSeats grid={grid} roster={roster} select={select}/> :
        scan ? <PatrolCamera camera={camera} restart={() => restart(n => n + 1)} contestId={contest.id} people={roster} paused={!!person} select={select} manual={() => go("list")}/> :
        visible.length ? visible.map(p => <Button kind="ghost" className={s.candidate} key={p.userId} onClick={() => select(String(p.userId))}>
          {contest.seatingEnabled && <span className={s.seatNo}>{place(p) || "—"}</span>}
          <span className={s.person}>{name(p)}<small>{p.username}</small></span>
          <span className={s.state}>{confirmed(p) ? <StatusIndicator tone="success">{t("patrol.done")}</StatusIndicator> : t(`examStatus.${p.examStatus}`)}</span>
          <ChevronRight size={18}/>
        </Button>) : <div className={s.empty}>{home && roster.length && !participantsStale ?
          <StatusIndicator tone="success">{t("patrol.complete")}</StatusIndicator> : t("patrol.empty")}</div>}
    </main>
    {!scan && <nav>
      {contest.seatingEnabled && <Button kind="ghost" aria-current={seat ? "page" : undefined} onClick={() => go("seats")}><Grid size={21}/>{t("patrol.seats")}</Button>}
      <Button kind="primary" onClick={() => go("scan")}><Scan size={22}/>{t("patrol.scan")}</Button>
      <Button kind="ghost" aria-current={page === "list" ? "page" : undefined} onClick={() => go("list")}><List size={22}/>{t("patrol.list")}</Button>
    </nav>}
    {person && <Identity stream={camera.streamRef.current} key={person.userId + ":" + person.patrolEventId} contest={contest} person={person} seat={place(person)} close={() => select(null)}/>}
  </div>, document.body);
}
