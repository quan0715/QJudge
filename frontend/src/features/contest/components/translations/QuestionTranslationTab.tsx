import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QUESTION_LANGUAGE_NAMES, type QuestionLanguage } from "@/core/entities/questionTranslation.entity";
import type { ContestTranslationQuestion, ContestTranslationVersion } from "@/infrastructure/api/repositories";
import { Button, SegmentedChoice, StatusIndicator, TextArea } from "@/shared/ui/kit";
import { useContestTranslations } from "./ContestTranslations";
import { defaultTargets, fieldLabel, inProgress, orderedFields, TRANSLATION_NEED_TONE, versionNeed } from "./translationState";
import styles from "./Translations.module.scss";

const languageName = (language: string) => QUESTION_LANGUAGE_NAMES[language as QuestionLanguage] ?? language;

/** One question's translations beside its source, field by field; each field saves when it loses focus. */
export function QuestionTranslationTab({ questionId }: { questionId: string }) {
  const { t } = useTranslation("contest");
  const translations = useContestTranslations();
  const question = translations?.byQuestion.get(questionId);
  const [language, setLanguage] = useState<string>("");
  // Refresh once on entry, even if a response still omits the newly saved question.
  const refreshMissing = useEffectEvent(() => {
    if (translations && !question) void translations.refresh();
  });
  useEffect(() => { refreshMissing(); }, [questionId]);

  if (!translations || !question) return null;
  const version = question.versions.find((item) => item.language === language) ?? question.versions[0];
  const translateQuestion = (targets: string[]) =>
    void translations.start({ target_languages: targets, question_ids: [question.id] });

  if (!version) {
    return (
      <section className={styles.empty}>
        <p>{t("translations.empty")}</p>
        <Button size="sm" disabled={translations.busy} onClick={() => translateQuestion(defaultTargets([question]))}>
          {t("translations.translateQuestion")}
        </Button>
      </section>
    );
  }

  const need = versionNeed(version);
  return (
    <section className={styles.tab} aria-label={t("translations.tab")}>
      <div className={styles.toolbar}>
        {question.versions.length > 1 ? (
          <SegmentedChoice
            label={t("translations.language")}
            value={version.language}
            options={question.versions.map((item) => ({ value: item.language, label: languageName(item.language) }))}
            onChange={setLanguage}
          />
        ) : (
          <span className={styles.languageName}>{languageName(version.language)}</span>
        )}
        {need && <StatusIndicator tone={TRANSLATION_NEED_TONE[need]}>{t(`translations.status.${need}`)}</StatusIndicator>}
        <span className={styles.spacer} />
        {(need === "stale" || need === "failed") && (
          <Button size="sm" kind="ghost" disabled={translations.busy} onClick={() => translateQuestion([version.language])}>
            {t(translations.instructions ? "translations.retryTranslation" : "translations.retranslate")}
          </Button>
        )}
      </div>
      <div className={styles.columns} role="presentation">
        <span className={styles.columnHead}>{t("translations.original")} · {languageName(question.source_language)}</span>
        <span className={styles.columnHead}>{t("translations.translation")} · {languageName(version.language)}</span>
      </div>
      {orderedFields(question.fields).map((key) => (
        <TranslationRow
          key={`${version.language}:${key}`}
          fieldKey={key}
          question={question}
          version={version}
          disabled={!translations.state?.can_edit || inProgress(version)}
          onSave={(text, source) => translations.saveFields(question.id, version.language, { [key]: text }, { [key]: source })}
        />
      ))}
    </section>
  );
}

function TranslationRow({ fieldKey, question, version, disabled, onSave }: {
  fieldKey: string;
  question: ContestTranslationQuestion;
  version: ContestTranslationVersion;
  disabled: boolean;
  /** `source` is the original the text was written against. */
  onSave(text: string, source: string): Promise<boolean>;
}) {
  const { t } = useTranslation("contest");
  const saved = version.fields[fieldKey] ?? "";
  const source = question.fields[fieldKey];
  // The original on screen when the teacher started typing; a later change to it makes the save a conflict.
  const editedFrom = useRef(source);
  const [draft, setDraft] = useState(saved);
  const [previousSaved, setPreviousSaved] = useState(saved);
  if (previousSaved !== saved) {
    setPreviousSaved(saved);
    setDraft(saved);
  }
  const instructions = useContestTranslations()?.instructions;
  const label = instructions
    ? t(fieldKey === "rules" ? "examWorkspace.publish.rules" : "examWorkspace.publish.description")
    : fieldLabel(t, fieldKey);
  const suggestion = version.suggestions[fieldKey];
  // Only a saved translation can go out of date; an empty field simply waits to be filled.
  const stale = Boolean(saved) && version.stale_fields.includes(fieldKey) && !suggestion;
  return (
    <div className={styles.row}>
      <div className={styles.source}>
        <span className={styles.fieldLabel}>{label}</span>
        <div className={styles.sourceText}>{question.fields[fieldKey]}</div>
      </div>
      <div className={styles.target}>
        <TextArea
          label={label}
          hideLabel
          rows={Math.min(12, Math.max(instructions && fieldKey === "rules" ? 4 : 2, question.fields[fieldKey].split("\n").length))}
          value={draft}
          disabled={disabled}
          error={stale ? t("translations.fieldStale") : undefined}
          onFocus={() => {
            editedFrom.current = source;
          }}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            if (draft !== saved && draft.trim()) void onSave(draft, editedFrom.current);
          }}
        />
        {suggestion && (
          <div className={styles.suggestion}>
            <span className={styles.fieldLabel}>{t("translations.suggestion")}</span>
            <div className={styles.sourceText}>{suggestion}</div>
            <Button size="sm" kind="ghost" disabled={disabled} onClick={() => void onSave(suggestion, source)}>
              {t("translations.applySuggestion")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
