import { createElement, Fragment, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import * as Dialog from "@radix-ui/react-dialog";
import { Close, Video } from "@carbon/icons-react";
import type { ContestDetail, EventFeedItem } from "@/core/entities/contest.entity";
import { getEventTypeIcon, getEventTypeLabel } from "@/features/contest/constants/eventTaxonomy";
import { formatContestClockTime, formatContestMonthDay } from "@/features/contest/utils/contestTimeFormat";
import { EventDetail } from "./EventDetail";
import { PanelBar, PanelBarMeta, PanelBarTitle, ToolbarSegment, ToolbarSpacer, type StatusTone } from "@/shared/ui/kit";
import styles from "./EventTimeline.module.scss";

type Props = {
  contestId: string;
  events: EventFeedItem[];
  problems?: ContestDetail["problems"];
  /** The exam-wide feed names whose event it is; one student's timeline does not. */
  showStudent?: boolean;
  /** Reports the detail dialog opening and closing, so the surrounding view can hold its own keys meanwhile. */
  onModalChange?: (open: boolean) => void;
};

const clock = (value: string) => formatContestClockTime(value, undefined, { includeSeconds: true, hour12: false });
/** An event on the shared status palette: critical ones failed the exam's rules, penalized ones ask for review. */
const tone = (event: EventFeedItem): StatusTone => (event.priority === 0 ? "danger" : event.penalized ? "warning" : "neutral");

/** The one list of exam events: newest first, a row per event, opening its detail in a dialog. */
export function EventTimeline({ contestId, events, problems, showStudent = false, onModalChange }: Props) {
  const { t } = useTranslation("contest");
  const [open, setOpen] = useState<EventFeedItem | null>(null);
  const show = (event: EventFeedItem | null) => {
    setOpen(event);
    onModalChange?.(Boolean(event));
  };

  const sorted = useMemo(() => {
    const titles = new Map(problems?.map(p => [String(p.problemId), [p.label, p.title].filter(Boolean).join(". ")]));
    return events.map(event => {
      if (event.eventType !== "submit_code") return event;
      // Older activity records carry the bank problem ID in the English summary.
      const legacy = /^Submitted code for problem:\s*(\S+)$/i.exec(event.summary.trim());
      const id = event.metadata?.problem_id ?? legacy?.[1];
      if (id == null) return event;
      return { ...event, summary: titles.get(String(id)) ?? "" };
    }).sort((a, b) => Date.parse(b.firstAt) - Date.parse(a.firstAt));
  }, [events, problems]);
  const days = useMemo(() => new Set(sorted.map((event) => formatContestMonthDay(event.firstAt))), [sorted]);
  if (!sorted.length) return <p className={styles.quiet}>{t("examWorkspace.students.timelineEmpty")}</p>;

  return (
    <>
      <ol className={styles.list} aria-label={t("examWorkspace.students.timeline")}>
        {sorted.map((event, index) => {
          const label = getEventTypeLabel(t, event.eventType);
          const date = formatContestMonthDay(event.firstAt);
          const newDay = days.size > 1 && (index === 0 || date !== formatContestMonthDay(sorted[index - 1].firstAt));
          return (
            <Fragment key={event.incidentKey}>
              {newDay && <li role="separator" className={styles.day}>{date}</li>}
              <li>
                <button type="button" className={styles.row} data-status-tone={tone(event)} data-penalized={event.penalized}
                  data-student={showStudent || undefined} onClick={() => show(event)}>
                  <time className={styles.time} dateTime={event.firstAt}>{clock(event.firstAt)}</time>
                  <span className={styles.icon} aria-hidden="true">{createElement(getEventTypeIcon(event.eventType, event.priority), { size: 16 })}</span>
                  <span className={styles.main}>
                    <span className={styles.name}>{label}</span>
                    {event.summary && <span className={styles.reason}>{event.summary}</span>}
                  </span>
                  {showStudent && <span className={styles.student}>{event.userName}</span>}
                  <span className={styles.trail}>
                    {event.count > 1 && <span className={styles.numeral}>{"×" + event.count}</span>}
                    {event.hasEvidence && <Video size={16} aria-label={t("logs.evidenceAvailable")} />}
                  </span>
                </button>
              </li>
            </Fragment>
          );
        })}
      </ol>
      <Dialog.Root open={Boolean(open)} onOpenChange={(next) => { if (!next) show(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className={styles.overlay} />
          {open && (
            <Dialog.Content key={open.incidentKey} className={styles.dialog} aria-describedby={undefined}>
              <PanelBar>
                <span className={`${styles.icon} ${styles.barIcon}`} data-status-tone={tone(open)} aria-hidden="true">
                  {createElement(getEventTypeIcon(open.eventType, open.priority), { size: 16 })}
                </span>
                <Dialog.Title asChild><PanelBarTitle>{getEventTypeLabel(t, open.eventType)}</PanelBarTitle></Dialog.Title>
                {open.userName && <PanelBarMeta>{open.userName}</PanelBarMeta>}
                <ToolbarSpacer />
                <ToolbarSegment square aria-label={t("button.close")} onClick={() => show(null)}>
                  <Close size={16} aria-hidden="true" />
                </ToolbarSegment>
              </PanelBar>
              <EventDetail contestId={contestId} event={open} />
            </Dialog.Content>
          )}
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
