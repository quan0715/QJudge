import { useTranslation } from "react-i18next";
import { QUESTION_LANGUAGE_NAMES } from "@/core/entities/questionTranslation.entity";
import { Select } from "@/shared/ui/kit";

interface Props {
  language?: string;
  languages: string[];
  select: (value: string) => void;
}

export function QuestionLanguageSelect({ language, languages, select }: Props) {
  const { t } = useTranslation("contest");
  if (!language || languages.length < 2) return null;
  return (
    <Select
      label={t("questionLanguage")}
      hideLabel
      options={languages.map((value) => ({ value, label: QUESTION_LANGUAGE_NAMES[value] ?? value }))}
      value={language}
      onChange={select}
    />
  );
}
