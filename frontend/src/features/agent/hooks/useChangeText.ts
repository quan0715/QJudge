import { useTranslation } from "react-i18next";
import { changedBlocks, type Proposal } from "../domain/proposals";
import type { ProposalReviewState } from "./useProposalReview";

/** Says in a few words what a change does to the question. */
export function useChangeText({ drafts, originals }: Pick<ProposalReviewState, "drafts" | "originals">) {
  const { t } = useTranslation("agent");
  return ({ kind, key }: Proposal): string => {
    if (kind !== "update") return t(`review.${kind}`);
    const number = changedBlocks(originals[key], drafts[key].form).length;
    return number === 0 ? t("review.unchanged") : t("review.changes", { number });
  };
}
