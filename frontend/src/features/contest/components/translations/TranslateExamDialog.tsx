import { useState } from "react";
import { useTranslation } from "react-i18next";
import { QUESTION_LANGUAGES, QUESTION_LANGUAGE_NAMES, type QuestionLanguage } from "@/core/entities/questionTranslation.entity";
import { Choice, Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogClose, DialogFooter, DialogTitle, Select } from "@/shared/ui/kit";
import { useContestTranslations } from "./ContestTranslations";
import { defaultTargets, pendingQuestions } from "./translationState";
import styles from "./Translations.module.scss";

interface Props {
  open: boolean;
  onClose(): void;
}

/** Translate the whole paper: pick the languages, and every question missing or out of date is sent. */
export function TranslateExamDialog({ open, onClose }: Props) {
  const { t } = useTranslation("contest");
  const translations = useContestTranslations();
  const questions = translations?.state?.questions ?? [];
  const [source, setSource] = useState<"" | QuestionLanguage>("");
  const [picked, setPicked] = useState<string[] | null>(null);
  const targets = (picked ?? defaultTargets(questions)).filter((language) => language !== source);
  const pending = pendingQuestions(questions, targets, source);

  const toggle = (language: string, checked: boolean) =>
    setPicked(checked ? [...targets, language] : targets.filter((value) => value !== language));

  const submit = async () => {
    if (!translations) return;
    const started = await translations.start({
      target_languages: targets,
      ...(source ? { source_language: source } : {}),
    });
    if (started) onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} size="sm">
      <DialogBar>
        <DialogTitle>{t(translations?.instructions ? "translations.instructions" : "translations.translate")}</DialogTitle>
        <DialogClose label={t("common:button.close", "關閉")} />
      </DialogBar>
      <DialogBody className={styles.dialogBody}>
        <Select<"" | QuestionLanguage>
          label={t("translations.sourceLanguage")}
          value={source}
          onChange={setSource}
          options={[
            { value: "", label: t(translations?.instructions ? "translations.autoDetect" : "translations.perQuestion") },
            ...QUESTION_LANGUAGES.map((value) => ({ value, label: QUESTION_LANGUAGE_NAMES[value] })),
          ]}
        />
        <fieldset className={styles.targets}>
          <legend>{t("translations.targets")}</legend>
          {QUESTION_LANGUAGES.filter((language) => language !== source).map((language) => (
            <Choice
              key={language}
              type="checkbox"
              variant="row"
              checked={targets.includes(language)}
              onChange={(event) => toggle(language, event.target.checked)}
            >
              {QUESTION_LANGUAGE_NAMES[language]}
            </Choice>
          ))}
        </fieldset>
        {targets.length > 0 && pending.length === 0 && translations?.state && (
          <p role="status" className={styles.quiet}>{t(translations?.instructions ? "translations.current" : "translations.upToDate")}</p>
        )}
      </DialogBody>
      <DialogFooter>
        <DialogCancel onClick={onClose}>{t("common:button.cancel", "取消")}</DialogCancel>
        <DialogAction disabled={!pending.length || translations?.busy} onClick={() => void submit()}>
          {t(translations?.instructions ? "translations.startTranslation" : "translations.start", { count: pending.length })}
        </DialogAction>
      </DialogFooter>
    </Dialog>
  );
}
