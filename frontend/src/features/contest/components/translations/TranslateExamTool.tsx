import { useCallback, useState } from "react";
import { Translate } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { StatusTone } from "@/shared/ui/kit";
import { QuestionListToolButton } from "@/features/contest/components/questionList/QuestionListRail";
import { useContestTranslations } from "./ContestTranslations";
import { TranslateExamDialog } from "./TranslateExamDialog";
import { questionNeed, TRANSLATION_NEED_TONE } from "./translationState";

/** The question list's translate tool and the dialog it opens. */
export function TranslateExamTool({ onOpen }: { onOpen?: () => void }) {
  const { t } = useTranslation("contest");
  const translations = useContestTranslations();
  const [open, setOpen] = useState(false);
  if (!translations) return null;
  return (
    <>
      <QuestionListToolButton
        label={t("translations.translate")}
        icon={Translate}
        disabled={!translations.state?.questions.length}
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
      />
      <TranslateExamDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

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
