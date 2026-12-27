import { useState } from "react";
import { Translate } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { QuestionListToolButton } from "@/features/contest/components/questionList/QuestionListRail";
import { useContestTranslations } from "./ContestTranslations";
import { TranslateExamDialog } from "./TranslateExamDialog";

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
