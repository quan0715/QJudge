import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EventFeedItem } from "@/core/entities/contest.entity";
import { formatContestClockTime, formatContestMonthDay } from "@/features/contest/utils/contestTimeFormat";
import { EventEvidence } from "./EventEvidence";
import { StatusIndicator } from "@/shared/ui/kit";
import styles from "./EventTimeline.module.scss";

/** Metadata the detail already shows in its own way, or that only the backend needs. */
const HANDLED_KEYS = new Set([
  "submission_id", "problem_id", "reason", "source", "content", "action", "integrity", "incident_id", "incident_status", "transitions",
  "integrity_evidence_status", "integrity_evidence_sources", "occurrences", "content_truncated",
  "original_text_length", "captured_text_length", "text_length", "line_count",
]);
const META_LABEL_KEYS: Record<string, string> = {
  existing_device_id: "logs.meta.existingDeviceId",
  incoming_device_id: "logs.meta.incomingDeviceId",
  approved_by: "logs.meta.approvedBy",
  locked_at: "logs.meta.lockedAt",
  lock_reason: "logs.meta.lockReason",
  retry_count: "logs.meta.retryCount",
};

type Occurrence = { id: string; eventId: string; firstAt: string; durationMs: number; hasEvidence: boolean };

const clock = (value: string) => formatContestClockTime(value, undefined, { includeSeconds: true, hour12: false });
const moment = (value: string) => formatContestMonthDay(value) + " " + clock(value);
const number = (value: unknown) => (typeof value === "number" ? value : null);

function occurrencesOf(meta: Record<string, unknown>): Occurrence[] {
  if (!Array.isArray(meta.occurrences)) return [];
  return meta.occurrences.flatMap((value) => {
    const item = value as Record<string, unknown> | null;
    if (!item || typeof item.incident_id !== "string" || typeof item.event_id !== "string" || typeof item.first_at !== "string") return [];
    return [{ id: item.incident_id, eventId: item.event_id, firstAt: item.first_at, durationMs: number(item.duration_ms) ?? 0, hasEvidence: item.has_evidence === true }];
  });
}

/** Everything known about one event: why it fired, when, each time it happened, the recording and what was copied. */
export function EventDetail({ contestId, event }: { contestId: string; event: EventFeedItem }) {
  const { t } = useTranslation("contest");
  const meta = useMemo(() => event.metadata ?? {}, [event.metadata]);
  const occurrences = useMemo(() => occurrencesOf(meta), [meta]);
  const [picked, setPicked] = useState(0);
  const occurrence = occurrences[picked];
  const evidenceId = occurrence?.eventId ?? (event.source === "exam_event" ? event.eventId : undefined);
  const status = typeof meta.incident_status === "string" ? meta.incident_status : null;
  const clipboard = typeof meta.content === "string" || typeof meta.action === "string";
  const action = typeof meta.action === "string" ? meta.action : "copy";
  const extra = Object.entries(meta).filter(([key, value]) => !HANDLED_KEYS.has(key) && ["string", "number", "boolean"].includes(typeof value));

  return (
    <div className={styles.detail}>
      <dl className={styles.facts}>
        {event.summary && <div><dt>{t("logs.detail.reason")}</dt><dd>{event.summary}</dd></div>}
        <div>
          <dt>{t("logs.detail.time")}</dt>
          <dd className={styles.numeral}>
            {event.firstAt === event.lastAt ? moment(event.firstAt) : moment(event.firstAt) + " – " + clock(event.lastAt)}
          </dd>
        </div>
        {event.count > 1 && <div><dt>{t("logs.detail.count")}</dt><dd className={styles.numeral}>{event.count}</dd></div>}
        {status && (
          <div>
            <dt>{t("logs.detail.incidentStatus")}</dt>
            <dd><StatusIndicator tone={status === "restored" ? "success" : "warning"}>
              {t("examWorkspace.events.incident." + status, { defaultValue: status })}
            </StatusIndicator></dd>
          </div>
        )}
        {event.penalized && (
          <div>
            <dt>{t("logs.detail.penalized")}</dt>
            <dd><StatusIndicator tone="warning">{t("common.yes")}</StatusIndicator></dd>
          </div>
        )}
      </dl>

      {occurrences.length > 1 && (
        <section className={styles.detailSection}>
          <h3 className={styles.sectionTitle}>{t("logs.occurrences")}</h3>
          <div className={styles.occurrences} role="group" aria-label={t("logs.occurrences")}>
            {occurrences.map((item, index) => (
              <button key={item.id} type="button" className={styles.occurrence} aria-pressed={index === picked} onClick={() => setPicked(index)}>
                <span>{t("examWorkspace.events.nth", { index: index + 1 })}</span>
                <span className={styles.numeral}>{clock(item.firstAt)}</span>
                <span className={styles.quiet}>{(item.durationMs / 1000).toFixed(1) + "s"}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {evidenceId && <EventEvidence contestId={contestId} eventId={evidenceId} occurredAt={occurrence?.firstAt ?? event.firstAt} />}

      {clipboard && (
        <section className={styles.detailSection}>
          <div className={styles.sectionHead}>
            <h3 className={styles.sectionTitle}>{t("logs.detail.eventContent")}</h3>
            <span className={styles.quiet}>
              {[
                t("examWorkspace.events.clipboard." + action, { defaultValue: action }),
                number(meta.text_length) !== null ? t("logs.detail.clipboardTextLength", { count: number(meta.text_length) ?? undefined }) : "",
                number(meta.line_count) !== null ? t("logs.detail.clipboardLineCount", { count: number(meta.line_count) ?? undefined }) : "",
                meta.content_truncated === true ? t("logs.detail.contentTruncated", { captured: number(meta.captured_text_length), original: number(meta.original_text_length) }) : "",
              ].filter(Boolean).join(" · ")}
            </span>
          </div>
          {typeof meta.content === "string" && meta.content
            ? <pre className={styles.content}>{meta.content}</pre>
            : <p className={styles.quiet}>{t("logs.detail.noClipboardContent")}</p>}
        </section>
      )}

      {extra.length > 0 && (
        <dl className={styles.facts}>
          {extra.map(([key, value]) => (
            <div key={key}>
              <dt>{META_LABEL_KEYS[key] ? t(META_LABEL_KEYS[key], { defaultValue: key }) : key}</dt>
              <dd>{key === "locked_at" && typeof value === "string" ? moment(value)
                : typeof value === "boolean" ? t(value ? "common.yes" : "common.no") : String(value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
