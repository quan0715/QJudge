import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, Checkmark, Rating, type RatingValue, TextArea } from "@popcornt/ui";
import { getExamFeedback, sendExamFeedback } from "@/infrastructure/api/repositories/exam.repository";
import styles from "./ExamFeedback.module.scss";

type Status = "loading" | "ready" | "unavailable" | "sending" | "error" | "sent";

export function ExamFeedback({ contestId, preview = false }: { contestId: string; preview?: boolean }) {
  const { t } = useTranslation("contest");
  const id = useId();
  const [status, setStatus] = useState<Status>(preview ? "ready" : "loading");
  const [rating, setRating] = useState<RatingValue | null>(null);
  const [comment, setComment] = useState("");
  const [retry, setRetry] = useState(0);
  const message = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const sending = status === "sending";

  useEffect(() => {
    if (preview) return;
    let active = true;
    getExamFeedback(contestId).then(
      ({ submitted }) => { if (active) setStatus(submitted ? "sent" : "ready"); },
      () => { if (active) setStatus("unavailable"); },
    );
    return () => { active = false; };
  }, [contestId, preview, retry]);

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rating || inFlight.current) return;
    const form = event.currentTarget;
    inFlight.current = true;
    setStatus("sending");
    try {
      const text = comment.trim();
      const { submitted } = preview ? { submitted: true } : await sendExamFeedback(contestId, { rating, ...(text ? { comment: text } : {}) });
      setStatus(submitted ? "sent" : "error");
      if (submitted && form.contains(document.activeElement)) message.current?.focus();
    } catch {
      setStatus("error");
    } finally {
      inFlight.current = false;
    }
  };

  return (
    <section className={styles.feedback} aria-labelledby={id}>
      {status !== "sent" && <h2 id={id}>{t("precheck.feedback.title")}</h2>}
      <div ref={message} role="status" tabIndex={-1} aria-atomic="true">
        {status === "sent" && (
          <div className={styles.thanks} data-receipt={rating ? "sent" : "saved"}>
            <h2 id={id}>
              <span className={styles.mark} aria-hidden="true"><Checkmark size={24} /></span>
              {t("precheck.feedback.thanks")}
            </h2>
          </div>
        )}
        {status === "loading" && t("precheck.feedback.loading")}
      </div>
      {status === "unavailable" && (
        <>
          <p role="alert">{t("precheck.feedback.loadError")}</p>
          <Button kind="secondary" onClick={() => { setStatus("loading"); setRetry(n => n + 1); }}>
            {t("precheck.feedback.retry")}
          </Button>
        </>
      )}
      {(status === "ready" || sending || status === "error") && (
        <form onSubmit={send}>
          <Rating
            label={t("precheck.feedback.title")}
            align="start"
            value={rating}
            getLabel={score => t("precheck.feedback.stars", { score })}
            onChange={setRating}
            disabled={sending}
          />
          {rating && (
            <div className={styles.response}>
              <TextArea label={t("precheck.feedback.comment")} value={comment} rows={2}
                maxLength={1000} readOnly={sending} onChange={e => setComment(e.currentTarget.value)} />
              {status === "error" && <p role="alert">{t("precheck.feedback.sendError")}</p>}
              <Button type="submit" kind="secondary" size="lg" aria-disabled={sending}>
                {t(sending ? "precheck.feedback.sending" : "precheck.feedback.submit")}
              </Button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
