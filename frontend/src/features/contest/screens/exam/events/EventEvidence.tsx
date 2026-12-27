import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  getIntegrityEvidenceReview,
  type IntegrityEvidenceReview,
} from "@/infrastructure/api/repositories/exam.repository";
import { formatContestClockTime } from "@/features/contest/utils/contestTimeFormat";
import { buildEvidenceTimeSlices, filterEvidenceReviewItems, formatEvidenceRelativeRange } from "./evidenceSlices";
import { StatusIndicator } from "@/shared/ui/kit";
import styles from "./EventTimeline.module.scss";

const clock = (value: number | string) => formatContestClockTime(value, undefined, { includeSeconds: true, hour12: false });
const SOURCE_KEY = { screen_share: "examWorkspace.events.screen", webcam: "examWorkspace.events.webcam" } as const;

/** The recorded screen and webcam around one event, clip by clip, the two sources side by side. */
export function EventEvidence({ contestId, eventId, occurredAt }: { contestId: string; eventId: string; occurredAt: string }) {
  return <EvidenceReview key={JSON.stringify([contestId, eventId])} contestId={contestId} eventId={eventId} occurredAt={occurredAt} />;
}

function EvidenceReview({ contestId, eventId, occurredAt }: { contestId: string; eventId: string; occurredAt: string }) {
  const { t } = useTranslation("contest");
  const [{ review, failed }, setState] = useState<{ review: IntegrityEvidenceReview | null; failed: boolean }>({
    review: null, failed: false,
  });

  useEffect(() => {
    let active = true;
    getIntegrityEvidenceReview(contestId, eventId)
      .then((review) => { if (active) setState({ review, failed: false }); })
      .catch(() => { if (active) setState({ review: null, failed: true }); });
    return () => { active = false; };
  }, [contestId, eventId]);

  const items = review ? filterEvidenceReviewItems(review.items) : [];
  const slices = buildEvidenceTimeSlices(items);
  const occurredAtMs = Date.parse(occurredAt);
  const counts = { screen_share: items.filter((item) => item.source === "screen_share"), webcam: items.filter((item) => item.source === "webcam") };

  return (
    <section className={styles.detailSection} aria-busy={!review && !failed}>
      <div className={styles.sectionHead}>
        <h3 className={styles.sectionTitle}>{t("logs.detail.evidenceTimeline")}</h3>
        {review && (
          <StatusIndicator tone={review.evidenceStatus === "available" ? "success" : review.evidenceStatus === "unavailable" ? "danger" : "neutral"}>
            {t("examWorkspace.events.evidence." + review.evidenceStatus)}
          </StatusIndicator>
        )}
      </div>
      {failed ? <p role="alert" className={styles.quiet}>{t("logs.detail.evidenceLoadFailed")}</p>
        : !review ? <p className={styles.quiet}>{t("logs.detail.loadingEvidence")}</p>
          : slices.length === 0 ? <p className={styles.quiet}>{t("logs.detail.noIntegrityEvidence")}</p>
            : slices.map((slice) => (
              <div key={slice.startAtMs + ":" + slice.endAtMs} className={styles.slice}>
                <p className={styles.sliceHead}>
                  <span className={styles.numeral}>{clock(slice.startAtMs) + " – " + clock(slice.endAtMs)}</span>
                  {Number.isFinite(occurredAtMs) && (
                    <span className={styles.quiet}>
                      {formatEvidenceRelativeRange(slice.startAtMs, slice.endAtMs, occurredAtMs,
                        (key, defaultValue, values) => String(t(key, { defaultValue, ...values })))}
                    </span>
                  )}
                </p>
                <div className={styles.clips}>
                  {slice.items.map((item) => {
                    const list = counts[item.source];
                    const label = t(SOURCE_KEY[item.source]) + " " + (list.findIndex((other) => other.chunkId === item.chunkId) + 1) + "/" + list.length;
                    return (
                      <figure key={item.chunkId} className={styles.clip}>
                        {item.url ? <video aria-label={label} controls preload="metadata" src={item.url} />
                          : <span className={styles.clipMissing}>{item.status}</span>}
                        <figcaption>{label}</figcaption>
                      </figure>
                    );
                  })}
                </div>
              </div>
            ))}
    </section>
  );
}
