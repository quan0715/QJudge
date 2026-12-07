import { useCallback, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft, ChevronDown, ChevronUp, DocumentView, Screen, Time, Video, WarningAlt, Wifi, WifiOff, type CarbonIconType,
} from "@carbon/icons-react";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import { Avatar } from "@/shared/ui/avatar";
import { StatusIndicator } from "@/shared/ui/kit";
import { EXAM_STATUS } from "@/features/contest/constants/statusTones";
import { isParticipantLive } from "@/features/contest/domain/participantRoster";
import { useContestAdmin } from "../../../../../contexts";
import { useParticipantDashboard } from "../../../../../hooks/useParticipantDashboard";
import { EventTimeline } from "../../../events/EventTimeline";
import { ProctorActions } from "../../../students/ProctorActions";
import styles from "./LiveWorkbench.module.scss";

const REFRESH_MS = 10_000;
const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const formatAt = (value: string | null | undefined) => (value ? clock.format(new Date(value)) : "—");

type Props = {
  classroomId: string;
  contest: ContestDetail;
  participant: ContestParticipant;
  /** The exam window is open (kept current by the proctor step), so refresh and offer in-exam actions. */
  live: boolean;
  neighbours: { previous: string | null; next: string | null };
  onFocus: (id: string) => void;
  onBack: () => void;
  onOpenAnswers: () => void;
  onModalChange: (open: boolean) => void;
};

function Fact({ icon: Icon, label, alert, children }: { icon: CarbonIconType; label: string; alert?: boolean; children: ReactNode }) {
  return <div data-alert={alert || undefined}>
    <dt><Icon size={16} aria-hidden="true" />{label}</dt>
    <dd>{children}</dd>
  </div>;
}

/** Everything a proctor needs to deal with the student on the stage: who, how connected, actions and what happened. */
export function FocusPanel({ classroomId, contest, participant, live, neighbours, onFocus, onBack, onOpenAnswers, onModalChange }: Props) {
  const { t } = useTranslation("contest");
  const { refreshParticipants } = useContestAdmin();
  const studentId = String(participant.userId);
  const { data, refresh } = useParticipantDashboard(contest.id, studentId, live ? { refreshIntervalMs: REFRESH_MS } : undefined);
  const onChanged = useCallback(async () => { await Promise.all([refreshParticipants?.(), refresh?.()]); }, [refresh, refreshParticipants]);

  const name = participant.displayName || participant.username;
  const status = data?.participant.examStatus ?? participant.examStatus ?? "not_started";
  const connection = isParticipantLive(participant) ? "live" : participant.connectionStatus === "online" ? "online" : "offline";
  const sources = participant.liveMonitoringSources ?? [];
  const violations = data?.participant.violationCount ?? participant.violationCount;

  return <aside className={styles.panel} aria-label={name}>
    <div className={styles.panelBar}>
      <button type="button" className={styles.squareButton} aria-label={t("examWorkspace.proctor.live.back")} onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" />
      </button>
      <span className={styles.stepper}>
        <button type="button" className={styles.squareButton} aria-label={t("examWorkspace.students.previous")}
          disabled={!neighbours.previous} onClick={() => neighbours.previous && onFocus(neighbours.previous)}>
          <ChevronUp size={16} aria-hidden="true" />
        </button>
        <button type="button" className={styles.squareButton} aria-label={t("examWorkspace.students.next")}
          disabled={!neighbours.next} onClick={() => neighbours.next && onFocus(neighbours.next)}>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </span>
    </div>
    <div className={styles.panelBody}>
      <div className={styles.identity}>
        <Avatar identity={studentId} name={name} size="lg" />
        <div className={styles.identityText}>
          <p className={styles.status}><StatusIndicator {...EXAM_STATUS[status]}>{t("examStatus." + status)}</StatusIndicator></p>
          <h2 className={styles.name}>{name}</h2>
          {participant.displayName && participant.displayName !== participant.username && <p className={styles.meta}>{participant.username}</p>}
        </div>
      </div>
      <dl className={styles.facts}>
        <Fact icon={connection === "offline" ? WifiOff : Wifi} label={t("examWorkspace.students.monitoring.connection")} alert={connection === "offline"}>
          {t("examWorkspace.students.monitoring." + connection)}
        </Fact>
        <Fact icon={Screen} label={t("examWorkspace.students.monitoring.screen")}>
          {t(sources.includes("screen_share") ? "examWorkspace.students.monitoring.sharing" : "examWorkspace.students.monitoring.notSharing")}
        </Fact>
        <Fact icon={Video} label={t("examWorkspace.students.monitoring.webcam")}>
          {t(sources.includes("webcam") ? "examWorkspace.students.monitoring.sharing" : "examWorkspace.students.monitoring.notSharing")}
        </Fact>
        <Fact icon={Time} label={t("examWorkspace.students.monitoring.lastSeen")}>{formatAt(participant.lastCheckpointAt)}</Fact>
        <Fact icon={WarningAlt} label={t("examWorkspace.students.violations")} alert={violations > 0}>{violations}</Fact>
      </dl>
      <div className={styles.panelActions}>
        {data && <ProctorActions classroomId={classroomId} contest={contest} studentId={studentId} dashboard={data}
          running={live} onChanged={onChanged} onModalChange={onModalChange} />}
        <button type="button" className={styles.textButton} onClick={onOpenAnswers}>
          <DocumentView size={16} aria-hidden="true" />{t("examWorkspace.proctor.live.openAnswers")}
        </button>
      </div>
      <section className={styles.events}>
        <h3 className={styles.sectionTitle}>{t("examWorkspace.students.timeline")}</h3>
        <EventTimeline contestId={contest.id} events={data?.eventFeed ?? []} onModalChange={onModalChange} />
      </section>
    </div>
  </aside>;
}
