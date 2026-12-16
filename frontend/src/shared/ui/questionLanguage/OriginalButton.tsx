import { Translate } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/kit";
import type { QuestionLanguage } from "./useQuestionLanguage";

/** Switches a translated question between its translation and the original; its label names what a press shows. */
export function OriginalButton({ language, className }: { language: QuestionLanguage; className?: string }) {
  const { t } = useTranslation("contest");
  if (!language.translated) return null;
  return (
    <Button size="sm" kind="ghost" className={className} onClick={language.toggleOriginal}>
      <Translate size={16} aria-hidden />
      {t(language.showOriginal ? "translations.showTranslation" : "translations.showOriginal")}
    </Button>
  );
}
