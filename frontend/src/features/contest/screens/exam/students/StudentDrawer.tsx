import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Clipboard,
  Close,
  IdCard,
  Locked,
  Login,
  Logout,
  Screen,
  Time,
  Video,
  Wifi,
  WifiOff,
  type UiIcon,
} from "@popcornt/ui";
import { Avatar } from "@/shared/ui/avatar";
import type { ContestDetail, ExamStatusType, ParticipantDashboard } from "@/core/entities/contest.entity";
import { useParticipantActions } from "../../../hooks/useParticipantActions";
import { ConfirmAttendance } from "../../../components/participants/ConfirmAttendance";
import { Button, PanelBar, StatusIndicator, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import { EXAM_STATUS } from "@/features/contest/constants/statusTones";
import { formatScoreCompact } from "@/features/contest/utils/scoreFormat";
import { useContestAdmin } from "../../../contexts";
import { useParticipantDashboard } from "../../../hooks/useParticipantDashboard";
import { EventTimeline } from "../events/EventTimeline";
import { ProctorActions } from "./ProctorActions";
import { StudentAnswers } from "./StudentAnswers";
import { questionAnchor } from "./studentQuestionAnchor";
import { CASE_STATUS, caseItems, studentNeighbours, type AnswerFilter, type CaseItem, type CaseTone } from "./studentsModel";
import styles from "./StudentDrawer.module.scss";

type Props = {
  now: number;
  classroomId: string;
  contest: ContestDetail;
  studentId: string;
  /** The list the drawer was opened from, in its order; J, K and the arrows walk through it. */
  order: readonly string[];
  onSelect: (studentId: string) => void;
  onClose: () => void;
};

/** While the exam runs, the live status is refreshed this often. */
const LIVE_REFRESH_MS = 10_000;
const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const moment = new Intl.DateTimeFormat(undefined, { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const formatAt = (value: string | null | undefined, format: Intl.DateTimeFormat) => (value ? format.format(new Date(value)) : "—");
const COUNTED_TONES: CaseTone[] = ["full", "partial", "zero", "pending"];

function typing(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/** One student, over whatever list opened them: who they are, how they are doing or did, and their paper. */
export default function StudentDrawer({ now, classroomId, contest, studentId, order, onSelect, onClose }: Props) {
  const { t } = useTranslation("contest");
  const { participants, refreshParticipants } = useContestAdmin();
  const running = now >= Date.parse(contest.startTime) && now < Date.parse(contest.endTime);
  const roster = participants.find((participant) => String(participant.userId) === studentId);
  // The roster includes members who do not yet have an attempt or a dashboard.
  const awaitingFirstAction = roster?.examStatus === "not_started" && !roster.joinedAt && roster.checkInState === "missing";
  const { data, loading, error, refresh } = useParticipantDashboard(contest.id, awaitingFirstAction ? null : studentId, running ? { refreshIntervalMs: LIVE_REFRESH_MS } : undefined);
  const previousRunning = useRef(running);
  useEffect(() => {
    if (previousRunning.current === running) return;
    previousRunning.current = running;
    void refresh();
  }, [running, refresh]);
  const [answerFilter, setAnswerFilter] = useState<AnswerFilter>("all");
  const [current, setCurrent] = useState<string | null>(null);
  const [actionOpen, setActionOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);
  const modalActive = actionOpen || eventOpen;
  const onActionChanged = useCallback(async () => {
    await Promise.all([refreshParticipants?.(), refresh?.()]);
  }, [refresh, refreshParticipants]);
  const report = useParticipantActions({ contestId: contest.id, userId: studentId, onChanged: onActionChanged });
  const neighbours = studentNeighbours(order, studentId);
  const name = data ? data.participant.displayName || data.participant.username : roster ? roster.displayName || roster.username : studentId;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Something opened over the drawer, such as the student search, already used the key.
      if (modalActive || event.defaultPrevented) return;
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
      const target = event.key === "j" ? neighbours.next : event.key === "k" ? neighbours.previous : null;
      if (target) onSelect(target);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [modalActive, neighbours.next, neighbours.previous, onClose, onSelect]);

  function jump(id: string) {
    setCurrent(id);
    const target = document.getElementById(questionAnchor(id));
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    else {
      // The question is filtered out: show every question, then scroll once it is drawn.
      setAnswerFilter("all");
      requestAnimationFrame(() => document.getElementById(questionAnchor(id))?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  return <div className={styles.drawer} role="dialog" aria-label={name}>
    <PanelBar>
      <ToolbarSegment square aria-label={t("examWorkspace.students.close")} onClick={onClose}>
        <Close size={16} aria-hidden="true" />
      </ToolbarSegment>
      {contest.attendanceCheckEnabled && roster && <ConfirmAttendance patrol={contest.attendancePatrol} key={studentId} contestId={contest.id} student={roster} />}
      <ToolbarSpacer />
      {data && <ToolbarSegment disabled={report.busy} onClick={() => void report.downloadReport(name)}>
        {t("participants.actions.download")}
      </ToolbarSegment>}
      <ToolbarSegment square aria-label={t("examWorkspace.students.previous")}
        disabled={!neighbours.previous} onClick={() => neighbours.previous && onSelect(neighbours.previous)}>
        <ChevronUp size={16} aria-hidden="true" />
      </ToolbarSegment>
      <ToolbarSegment square aria-label={t("examWorkspace.students.next")}
        disabled={!neighbours.next} onClick={() => neighbours.next && onSelect(neighbours.next)}>
        <ChevronDown size={16} aria-hidden="true" />
      </ToolbarSegment>
    </PanelBar>
    <div className={styles.body}>
      <section className={styles.rail} aria-label={t("examWorkspace.students.summary")}>
        {data ? (
          <>
            <CaseSummary contest={contest} dashboard={data} running={running} current={current} onJump={jump} onEventOpen={setEventOpen} />
            <ProctorActions classroomId={classroomId} contest={contest} studentId={studentId} dashboard={data}
              running={running} onChanged={onActionChanged} onModalChange={setActionOpen} />
          </>
        )
          : roster?.examStatus === "not_started" && !loading
            ? <Identity id={studentId} status={roster.examStatus} name={name} meta={roster.displayName && roster.displayName !== roster.username ? roster.username : ""} />
            : <div className={styles.railState}>
              {error ? <p role="alert">{t("examWorkspace.students.loadFailed")}</p> : loading ? <p>{t("examWorkspace.students.loading")}</p> : null}
            </div>}
      </section>
      <div className={styles.sheet}>
        {data && <StudentAnswers classroomId={classroomId} contestId={contest.id} studentId={studentId} dashboard={data}
          filter={answerFilter} onFilter={setAnswerFilter} />}
      </div>
    </div>
  </div>;
}

function Identity({ id, status, name, meta }: { id: string; status: string; name: string; meta: string }) {
  const { t } = useTranslation("contest");
  return <div className={styles.identity}>
    <Avatar identity={id} name={name} size="lg" />
    <div className={styles.identityText}>
      <p className={styles.status}><StatusIndicator {...EXAM_STATUS[status as ExamStatusType]}>{t("examStatus." + status)}</StatusIndicator></p>
      <h2 className={styles.name}>{name}</h2>
      {meta && <p className={styles.meta}><IdCard size={16} aria-hidden="true" />{meta}</p>}
    </div>
  </div>;
}

/** One fact about the student, its icon saying what it is at a glance. */
function Fact({ icon: Icon, label, children, alert }: { icon: UiIcon; label: string; children: React.ReactNode; alert?: boolean }) {
  return <div>
    <dt><Icon size={16} aria-hidden="true" />{label}</dt>
    <dd data-alert={alert || undefined}>{children}</dd>
  </div>;
}

/** What a proctor watches: whether the student is connected and sharing, and how far they have got. */
function LiveStatus({ dashboard, items }: { dashboard: ParticipantDashboard; items: CaseItem[] }) {
  const { t } = useTranslation("contest");
  const { participant } = dashboard;
  const sources = participant.liveMonitoringSources ?? [];
  const connection = participant.connectionStatus ?? "offline";
  const answered = items.filter((item) => item.tone !== "blank").length;
  return <section className={styles.live} aria-label={t("examWorkspace.students.monitoring.title")}>
    <h3 className={styles.sectionTitle}>{t("examWorkspace.students.monitoring.title")}</h3>
    <dl className={styles.facts}>
      <Fact icon={connection === "offline" ? WifiOff : Wifi} label={t("examWorkspace.students.monitoring.connection")} alert={connection === "offline"}>
        <span className={styles.signal} data-signal={connection}>{t("examWorkspace.students.monitoring." + connection)}</span>
      </Fact>
      <Fact icon={Screen} label={t("examWorkspace.students.monitoring.screen")}>
        {t(sources.includes("screen_share") ? "examWorkspace.students.monitoring.sharing" : "examWorkspace.students.monitoring.notSharing")}
      </Fact>
      <Fact icon={Video} label={t("examWorkspace.students.monitoring.webcam")}>
        {t(sources.includes("webcam") ? "examWorkspace.students.monitoring.sharing" : "examWorkspace.students.monitoring.notSharing")}
      </Fact>
      <Fact icon={Time} label={t("examWorkspace.students.monitoring.lastSeen")}>{formatAt(participant.lastCheckpointAt, clock)}</Fact>
      <Fact icon={Clipboard} label={t("examWorkspace.students.monitoring.progress")}>{answered + " / " + items.length}</Fact>
    </dl>
  </section>;
}

function CaseSummary({ contest, dashboard, running, current, onJump, onEventOpen }: {
  contest: ContestDetail; dashboard: ParticipantDashboard; running: boolean; current: string | null;
  onJump: (id: string) => void; onEventOpen: (open: boolean) => void;
}) {
  const { t } = useTranslation("contest");
  const { participant, overview } = dashboard;
  const items = useMemo(() => caseItems(dashboard), [dashboard]);
  const named = participant.displayName && participant.displayName !== participant.username;
  const meta = [named ? participant.username : "", participant.email].filter(Boolean).join(" · ");
  const percent = overview.maxScore > 0 ? Math.round((overview.totalScore / overview.maxScore) * 100) : null;
  const tally = COUNTED_TONES.map((tone) => [tone, items.filter((item) => item.tone === tone).length] as const).filter(([, count]) => count > 0);
  return <>
    <Identity id={String(participant.userId)} status={participant.examStatus} name={participant.displayName || participant.username} meta={meta} />
    {running ? <LiveStatus dashboard={dashboard} items={items} /> : (
      <div className={styles.score}>
        <span className={styles.caption}>{t("examWorkspace.students.totalScore")}</span>
        <p className={styles.scoreValue}>
          <strong>{formatScoreCompact(overview.totalScore)}</strong>
          <span>{"/ " + formatScoreCompact(overview.maxScore)}</span>
          {percent !== null && <span>{percent}%</span>}
        </p>
        {overview.rank ? <span className={styles.caption}>{t("examWorkspace.students.rank", { rank: overview.rank, count: overview.totalParticipants })}</span> : null}
      </div>
    )}
    <dl className={styles.facts}>
      <Fact icon={Login} label={t("examWorkspace.students.startedAt")}>{formatAt(participant.startedAt, moment)}</Fact>
      <Fact icon={Logout} label={t("examWorkspace.students.submittedAt")}>{formatAt(participant.leftAt, moment)}</Fact>
      <Fact icon={AlertCircle} label={t("examWorkspace.students.violations")} alert={participant.violationCount > 0}>{participant.violationCount}</Fact>
      {participant.lockReason ? <Fact icon={Locked} label={t("examWorkspace.students.lockReason")} alert>{participant.lockReason}</Fact> : null}
    </dl>
    <div className={styles.section}>
      <div className={styles.sectionHead}>
        <h3 className={styles.sectionTitle}>{t("examWorkspace.students.questions")}</h3>
        <span className={styles.tally}>{tally.map(([tone, count]) => t("examWorkspace.students.tones." + tone) + " " + count).join(" · ")}</span>
      </div>
      <div className={styles.tiles} role="group" aria-label={t("examWorkspace.students.questions")}>
        {items.map((item) => (
          <Button key={item.id} kind="ghost" flush className={styles.tile} data-status-tone={CASE_STATUS[item.tone].tone} aria-current={item.id === current || undefined}
            title={(item.score === null ? "—" : formatScoreCompact(item.score)) + " / " + formatScoreCompact(item.max)} onClick={() => onJump(item.id)}>
            {item.label}
          </Button>
        ))}
      </div>
    </div>
    <div className={styles.section}>
      <h3 className={styles.sectionTitle}>{t("examWorkspace.students.timeline")}</h3>
      <EventTimeline contestId={contest.id} problems={contest.problems} events={dashboard.eventFeed} onModalChange={onEventOpen} />
    </div>
  </>;
}
