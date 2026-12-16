import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, Checkmark, Star, StarFilled, TextArea } from "@popcornt/ui";
import { getExamFeedback, sendExamFeedback } from "@/infrastructure/api/repositories/exam.repository";
import styles from "./ExamFeedback.module.scss";

const scores = [1, 2, 3, 4, 5];

type Status = "loading" | "ready" | "unavailable" | "sending" | "error" | "sent";

export function ExamFeedback({ contestId }: { contestId: string }) {
  const { t } = useTranslation("contest");
  const id = useId();
  const [status, setStatus] = useState<Status>("loading");
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [retry, setRetry] = useState(0);
  const message = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const sending = status === "sending";

  useEffect(() => {
    let active = true;
    getExamFeedback(contestId).then(
      ({ submitted }) => { if (active) setStatus(submitted ? "sent" : "ready"); },
      () => { if (active) setStatus("unavailable"); },
    );
    return () => { active = false; };
  }, [contestId, retry]);

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rating || inFlight.current) return;
    const form = event.currentTarget;
    inFlight.current = true;
    setStatus("sending");
    try {
      const text = comment.trim();
      const { submitted } = await sendExamFeedback(contestId, { rating, ...(text ? { comment: text } : {}) });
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
            {rating > 0 && (
              <div className={styles.stars} aria-label={t("precheck.feedback.stars", { score: rating })} role="img">
                {scores.map(score => {
                  const Icon = score <= rating ? StarFilled : Star;
                  return <span key={score} data-filled={score <= rating} aria-hidden="true"><Icon size={24} /></span>;
                })}
              </div>
            )}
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
          <fieldset disabled={sending} aria-labelledby={id} onPointerLeave={() => setHover(0)}>
            {scores.map(score => {
              const filled = score <= (hover || rating);
              const Icon = filled ? StarFilled : Star;
              return (
                <label key={score} onPointerEnter={e => {
                  if (!sending && e.pointerType !== "touch") setHover(score);
                }}>
                  <input type="radio" name={id} value={score} checked={rating === score}
                    className="pt-sr-only" aria-label={t("precheck.feedback.stars", { score })}
                    onChange={() => { setHover(0); setRating(score); }} />
                  <span data-filled={filled} aria-hidden="true"><Icon size={24} /></span>
                </label>
              );
            })}
          </fieldset>
          {rating > 0 && (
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
