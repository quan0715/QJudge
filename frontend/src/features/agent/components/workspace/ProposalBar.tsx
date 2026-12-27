import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Button, StatusIndicator } from "@/shared/ui/kit";
import { useChangeText } from "../../hooks/useChangeText";
import type { ReviewItem, ReviewNavigation } from "../../hooks/useReviewNavigation";
import styles from "./Workspace.module.scss";

interface ProposalBarProps {
  item: ReviewItem;
  navigation: ReviewNavigation;
}

/** The decision on the change on screen, and a way to apply all that are left. */
export function ProposalBar({ item, navigation }: ProposalBarProps) {
  const { t } = useTranslation("agent");
  const { review, items, decide, applyAll, resend } = navigation;
  const changeText = useChangeText(review);
  const id = useId();
  const { drafts, errors, submitting, applying } = review;
  const { key } = item.proposal;
  const { verdict } = drafts[key];
  const error = errors[key];
  const isBusy = submitting || applying;
  /** A decided change offers only what it has not been decided to be. */
  const offers = (decision: typeof verdict) => isBusy || verdict !== decision;

  const undecided = items.filter(({ proposal }) => drafts[proposal.key].verdict === null);
  const blocking = undecided.find(({ proposal }) => errors[proposal.key]);
  const blockingError = blocking && errors[blocking.proposal.key];
  const canResend = !isBusy && undecided.length === 0;

  let status;
  if (isBusy) {
    status = <StatusIndicator tone="accent">{t(submitting ? "review.sending" : "review.applying")}</StatusIndicator>;
  } else if (verdict) {
    status = (
      <StatusIndicator tone="success">{t(verdict === "apply" ? "review.toApply" : "review.toDecline")}</StatusIndicator>
    );
  } else if (error) {
    status = <StatusIndicator tone="warning">{t(`error.${error}`)}</StatusIndicator>;
  } else {
    status = changeText(item.proposal);
  }

  return (
    <section className={styles.decision} aria-label={t("review.decide")}>
      <div id={`${id}-status`} role="status" className={styles.decisionStatus}>
        {status}
      </div>
      {items.length > 1 && !canResend && (
        <Button
          kind="ghost"
          disabled={isBusy || blocking !== undefined}
          aria-describedby={blocking && `${id}-all`}
          onClick={applyAll}
        >
          {t("review.applyAll")}
        </Button>
      )}
      {offers("decline") && (
        <Button disabled={isBusy} onClick={() => decide("decline")}>
          {t("review.decline")}
        </Button>
      )}
      {/* A declined change with an error has to be corrected first, and then it is undecided again. */}
      {offers("apply") && !(verdict && error && !isBusy) && (
        <Button
          kind={verdict && !isBusy ? undefined : "primary"}
          disabled={isBusy || Boolean(error)}
          aria-describedby={error ? `${id}-status` : undefined}
          onClick={() => decide("apply")}
        >
          {t("review.apply")}
        </Button>
      )}
      {canResend && (
        <Button kind="primary" onClick={resend}>
          {t("review.resend")}
        </Button>
      )}
      {!isBusy && blocking && blockingError && items.length > 1 && (
        // For the question on screen the reason is there already.
        <p id={`${id}-all`} className={blocking === item ? styles.srOnly : styles.decisionReason}>
          {t("review.reason", { questions: blocking.name, reason: t(`error.${blockingError}`) })}
        </p>
      )}
    </section>
  );
}
