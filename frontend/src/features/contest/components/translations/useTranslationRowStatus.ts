import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { StatusTone } from "@/shared/ui/kit";
import { useContestTranslations } from "./ContestTranslations";
import { questionNeed, TRANSLATION_NEED_TONE } from "./translationState";

/** A question list row's translation state, or nothing when its translations need no attention. */
export function useTranslationRowStatus() {
  const { t } = useTranslation("contest");
  const translations = useContestTranslations();
  return useCallback((questionId: string | null | undefined): { tone: StatusTone; label: string } | undefined => {
    if (!translations || !questionId) return undefined;
    const need = questionNeed(translations.byQuestion.get(questionId));
    return need ? { tone: TRANSLATION_NEED_TONE[need], label: t(`translations.status.${need}`) } : undefined;
  }, [translations, t]);
}
