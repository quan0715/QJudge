import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";
import { useTranslation } from "react-i18next";
import { Grid, List, Scan, ChevronLeft, ChevronRight, Close, Renew, Search } from "@popcornt/ui";
import type { ContestDetail, ContestParticipant as Person } from "@/core/entities/contest.entity";
import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import { getSeatPlan } from "@/infrastructure/api/repositories";
import { revokePatrol } from "@/infrastructure/api/repositories/attendance.repository";
import { Button, Dialog, DialogTitle, StatusIndicator, TextInput } from "@/shared/ui/kit";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { useToast } from "@/shared/contexts/ToastContext";
import { useContestAdmin } from "@/features/contest/contexts";
import { ConfirmAttendance } from "@/features/contest/components/participants/ConfirmAttendance";
import { getParticipantDisplayName as name } from "@/features/contest/domain/participantRoster";
import { EXAM_STATUS } from "@/features/contest/constants/statusTones";
import { getExamLockReason } from "@/features/contest/constants/eventTaxonomy";
import { isContestInExamWindow } from "@/features/contest/domain/examWindow";
import { useParticipantDashboard } from "@/features/contest/hooks/useParticipantDashboard";
import { ProctorActions } from "../../../students/ProctorActions";
import { PatrolSeats } from "./PatrolSeats";
import { PatrolCapture, PatrolExtras, SavedPatrolRecord } from "./PatrolExtras";
import { useCameraStream } from "@/features/contest/screens/attendance/hooks/useCameraStream";
import { PatrolCamera } from "./PatrolCamera";
import s from "./Patrol.module.scss";

type Page = "home" | "seats" | "list" | "scan";
type Filter = "all" | "waiting" | "done" | "issues" | "submittedMissing" | "activeMissing" | "unassigned";
const interrupted = (p: Person) => p.examStatus === "locked" || p.examStatus === "paused";
const confirmed = (p: Person) => p.checkInState === "confirmed";
const clock = (value: string) => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

function Identity({ person, seat, contest, close, getStream, wide, drafts, onBusy }: {
  wide: boolean;
  drafts: Map<string, string>;
  onBusy(value: boolean): void;
  getStream(): MediaStream | null; person: Person; seat?: string; contest: ContestDetail; close(): void;
}) {
  const { t } = useTranslation("contest");
  const { refreshParticipants } = useContestAdmin();
  const { showToast } = useToast();
  const [photo, setPhoto] = useState<Blob>();
  const [note, setNote] = useState(() => drafts.get(person.userId) ?? "");
  function changeNote(value: string) {
    setNote(value);
    if (value) drafts.set(person.userId, value);
    else drafts.delete(person.userId);
  }
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [taking, setTaking] = useState(false);
  const [undo, setUndo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [managing, manage] = useState(() => interrupted(person));
  const [acting, setActing] = useState(false);
  const { data, error, refresh } = useParticipantDashboard(contest.id, managing ? person.userId : null, { refreshIntervalMs: 5000 });
  const current = data?.participant ?? person;
  const locked = current.examStatus === "locked";
  const pending = busy || acting;
  const done = confirmed(person);
  const issue = interrupted(person);
  useEffect(() => { if (issue) manage(true); }, [issue]);
  useEffect(() => {
    onBusy(pending || taking);
    return () => onBusy(false);
  }, [onBusy, pending, taking]);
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
    if (pending) return;
    if (taking) setTaking(false);
    else close();
  }
  const title = t(taking ? "patrol.photo" : undo ? "patrol.undoQuestion" : "patrol.verify");
  const content = <>
    <div className={s.bar}>
      {wide ? <h2>{title}</h2> : <DialogTitle>{title}</DialogTitle>}
      <Button kind="ghost" aria-label={t("examWorkspace.students.close")} disabled={pending} onClick={dismiss}><Close size={22}/></Button>
    </div>
    <div className={s.identity}>
      {seat && <span>{seat}</span>}
      <div><strong>{name(person)}</strong><small>{person.username}</small></div>
    </div>
    {taking ? <PatrolCapture stream={stream} cancel={() => setTaking(false)}
      take={image => { setPhoto(image); setTaking(false); }}/> : <>
      <div className={s.details}>
        <dl>
          {!wide && <div><dt>{t("patrol.exam")}</dt><dd>{contest.name}</dd></div>}
          <div><dt>{t("patrol.attempt")}</dt><dd aria-live="polite"><StatusIndicator {...EXAM_STATUS[current.examStatus]}>{t(`examStatus.${current.examStatus}`)}</StatusIndicator></dd></div>
          <div><dt>{t("patrol.presence")}</dt><dd><StatusIndicator tone={done ? "success" : "neutral"}>{t(done ? "patrol.done" : "patrol.waiting")}</StatusIndicator></dd></div>
          {locked && <div><dt>{t("examWorkspace.students.lockReason")}</dt><dd>{getExamLockReason(t, current.lockReason)}</dd></div>}
        </dl>
        {!undo && current.examStatus !== "not_started" && (
          <div className={s.incident} inert={busy}>
            {!managing ? <Button kind="secondary" onClick={() => manage(true)}>{t("patrol.manage")}</Button>
              : error ? <Button onClick={() => void refresh()}>{t("patrol.retry")}</Button>
              : !data ? <span role="status">{t("examWorkspace.students.loading")}</span>
              : <>
                {current.examStatus === "paused" && <p role="status">{t("patrol.awaitResume")}</p>}
                <ProctorActions patrol classroomId={contest.boundClassroomId ?? ""} contest={contest} studentId={person.userId}
                  seat={seat} dashboard={data} running={isContestInExamWindow(contest, Date.now())}
                  onBusyChange={setActing} onChanged={async () => { await Promise.all([refresh(), refreshParticipants()]); }} />
              </>}
          </div>
        )}
        {!done && <PatrolExtras photo={photo} note={note} change={changeNote} busy={pending}
          remove={() => setPhoto(undefined)} open={() => { setStream(getStream()); setTaking(true); }}/>}
        {done && !undo && person.hasPatrolRecord && person.patrolEventId &&
          <SavedPatrolRecord contestId={contest.id} userId={person.userId} eventId={person.patrolEventId}/>}
      </div>
      {!done ? <div className={s.confirm} inert={acting}>
        <ConfirmAttendance patrol seat={seat} student={person} contestId={contest.id}
          onDone={() => { drafts.delete(person.userId); close(); }}
          note={note} photo={photo} onBusy={setBusy}/>
      </div> :
        <div className={s.bar}>
          {person.patrolEventId && <Button kind={undo ? "danger" : "ghost"} disabled={pending} onClick={undo ? revoke : () => setUndo(true)}>{t(undo ? "patrol.revoke" : "patrol.undo")}</Button>}
          <Button kind="primary" disabled={pending} onClick={undo ? () => setUndo(false) : close}>{t(undo ? "patrol.cancel" : "patrol.continue")}</Button>
        </div>}
    </>}
  </>;
  if (wide) return <section className={s.sheet} aria-label={title}>{content}</section>;
  return <Dialog open className={s.sheet} onClose={dismiss} preventCloseOnClickOutside={pending || !!note || !!photo}>
    {content}
  </Dialog>;
}

export function MobilePatrol({ contest, exit }: { contest: ContestDetail; exit(): void }) {
  const { t } = useTranslation("contest");
  const { participants, refreshParticipants, participantsStale } = useContestAdmin();
  const wide = useMediaQuery("(min-width: 760px)");
  const [drafts] = useState(() => new Map<string, string>());
  const [busy, setBusy] = useState(false);
  const [grid, setGrid] = useState<SeatGrid>([]);
  const [loaded, setLoaded] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [reload, retry] = useState(0);
  const [page, setPage] = useState<Page>(wide && contest.seatingEnabled ? "seats" : "home");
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
      setLoaded(true);
      setExcluded(plan.excludedUserIds ?? []);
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
  const queue = seat || scan ? pending : roster.filter(interrupted);
  const person = roster.find(p => String(p.userId) === selected);
  const place = (p: Person) => seats.get(String(p.userId));
  const filters: Record<Filter, (p: Person) => boolean> = {
    all: () => true,
    done: confirmed,
    waiting: p => !confirmed(p),
    issues: interrupted,
    submittedMissing: p => !confirmed(p) && p.examStatus === "submitted",
    activeMissing: p => !confirmed(p) && p.examStatus === "in_progress",
    unassigned: p => !place(p) && !excluded.includes(String(p.userId)),
  };
  const shortcuts: Filter[] = ["issues", "submittedMissing", "activeMissing"];
  if (contest.seatingEnabled && loaded && !failed) shortcuts.push("unassigned");
  const term = query.trim().toLowerCase();
  const visible = home ? pending : roster.filter(p => filters[filter](p) &&
    (seats.size && /^\d+-\d+$/.test(term) ? place(p) === term :
      [name(p), p.username, place(p)].some(value => value?.toLowerCase().includes(term))));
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
  const quickFilters = <div className={s.shortcuts}>
    {shortcuts.map(key => {
      const count = roster.filter(filters[key]).length;
      if (!count && filter !== key) return null;
      return <Button key={key} kind="ghost" aria-pressed={filter === key}
        onClick={() => go("list", filter === key ? "all" : key)}>{t(`patrol.${key}`)} {count}</Button>;
    })}
  </div>;
  return createPortal(<div className={s.patrol} data-map={seat || undefined} data-selected={!!person || undefined}>
    <header>
      {home ? <BrandLockup size={18}/> :
        <div><Button kind="ghost" disabled={busy} onClick={() => go("home")} aria-label={t("patrol.home")}><ChevronLeft size={22}/></Button><h2>{t(`patrol.${page}`)}</h2></div>}
      {wide && <strong>{contest.name}</strong>}
      <Button kind="ghost" disabled={busy} onClick={exit}>{t("patrol.exit")}<ChevronRight/></Button>
    </header>
    {participantsStale && <Button onClick={() => void refreshParticipants()}><Renew/>{t("patrol.retry")}</Button>}
    <main inert={wide && busy} ref={body} className={seat ? s.mapMain : undefined}>
      {home ? <>
        <section className={s.headline}>{!wide && <h1>{contest.name}</h1>}
          {contest.startTime && contest.endTime && <div className={s.time}>{clock(contest.startTime)} – {clock(contest.endTime)}</div>}
          {progress}
        </section>
        {!wide && quickFilters}
        <div className={s.listTitle}><h2>{t("patrol.pendingList")}</h2><Button kind="ghost" onClick={() => go("list", "waiting")}>{t("patrol.seeAll")}<ChevronRight/></Button></div>
      </> : progress}
      {page === "list" && <>
        <div className={s.search}><TextInput label={t("patrol.search")} type="search" hideLabel placeholder={t("patrol.search")} value={query} onChange={e => search(e.target.value)} icon={<Search size={20}/>}/></div>
        <div className={s.filters}>{(["all","waiting","done"] as const).map(f =>
          <Button kind="ghost" key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{t(`patrol.${f}`)}</Button>)}</div>
        {!wide && quickFilters}
      </>}
      {seat && !wide && roster.some(interrupted) && <div className={s.shortcuts}>
        <Button kind="ghost" onClick={() => go("list", "issues")}>{t("patrol.issues")} {roster.filter(interrupted).length}<ChevronRight/></Button>
      </div>}
      {seat ? failed ? <Button onClick={() => retry(n => n + 1)}>{t("patrol.retry")}</Button> :
        !grid.length ? <div className={s.empty} role="status">
          {t(loaded ? "patrol.empty" : "examWorkspace.students.loading")}
        </div> : <PatrolSeats grid={grid} roster={roster} selected={selected} select={select}/> :
        scan ? <PatrolCamera camera={camera} restart={() => restart(n => n + 1)} contestId={contest.id} people={roster} paused={!!person} select={select} manual={() => go("list")}/> :
        visible.length ? visible.map(p => <Button kind="ghost" className={s.candidate} aria-pressed={selected === String(p.userId)} key={p.userId} onClick={() => select(String(p.userId))}>
          {contest.seatingEnabled && <span className={s.seatNo}>{place(p) || "—"}</span>}
          <span className={s.person}>{name(p)}<small>{p.username}</small></span>
          <span className={s.state}>
            <StatusIndicator tone={confirmed(p) ? "success" : "neutral"}>{t(confirmed(p) ? "patrol.done" : "patrol.waiting")}</StatusIndicator>
            {interrupted(p) ? <StatusIndicator {...EXAM_STATUS[p.examStatus]}>{t(`examStatus.${p.examStatus}`)}</StatusIndicator> : <small>{t(`examStatus.${p.examStatus}`)}</small>}
          </span>
          <ChevronRight size={18}/>
        </Button>) : <div className={s.empty}>{home && roster.length && !participantsStale ?
          <StatusIndicator tone="success">{t("patrol.complete")}</StatusIndicator> : t("patrol.empty")}</div>}
    </main>
    {!scan && <nav inert={wide && busy}>
      <Button kind={!contest.seatingEnabled && home ? "primary" : "ghost"} onClick={() => go("scan")}><Scan size={22}/>{t("patrol.scan")}</Button>
      {contest.seatingEnabled && <Button kind={seat || home ? "primary" : "ghost"} aria-current={seat ? "page" : undefined} onClick={() => go("seats")}><Grid size={21}/>{t("patrol.seats")}</Button>}
      <Button kind={page === "list" ? "primary" : "ghost"} aria-current={page === "list" ? "page" : undefined} onClick={() => go("list")}><List size={22}/>{t("patrol.list")}</Button>
    </nav>}
    <aside className={s.side}>
      {person ? <Identity getStream={() => camera.streamRef.current} key={person.userId + ":" + person.patrolEventId}
        contest={contest} person={person} seat={place(person)} close={() => select(null)}
        wide={wide} drafts={drafts} onBusy={setBusy}/> :
        wide && <>
          <div className={s.sideHead}><h2>{t("patrol.verify")}</h2>{quickFilters}</div>
          <h3>{t(seat || scan ? "patrol.pendingList" : "patrol.issues")}</h3>
          <div className={s.queue}>
            {queue.map(p => <Button kind="ghost" className={s.candidate} key={p.userId} onClick={() => select(String(p.userId))}>
              {contest.seatingEnabled && <span className={s.seatNo}>{place(p) || "—"}</span>}
              <span className={s.person}>{name(p)}<small>{p.username}</small></span>
              <span className={s.state}><StatusIndicator {...EXAM_STATUS[p.examStatus]}>{t(`examStatus.${p.examStatus}`)}</StatusIndicator></span>
            </Button>)}
            {!queue.length && <div className={s.empty}>{t(participantsStale || !roster.length || pending.length ? "patrol.empty" : "patrol.complete")}</div>}
          </div>
        </>}
    </aside>
  </div>, document.body);
}
