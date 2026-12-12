import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, TextArea } from "@/shared/ui/kit";
import type { ContestTranslationQuestion, ContestTranslationVersion } from "@/infrastructure/api/repositories/contestTranslations.repository";
import styles from "./TranslationTools.module.scss";

interface Props {
  question: ContestTranslationQuestion;
  version: ContestTranslationVersion;
  disabled: boolean;
  onDirtyChange: (dirty: boolean) => void;
  save: (fields: Record<string, string>, revision: string) => Promise<boolean>;
}

export function TranslationFields({ question, version, disabled, save, onDirtyChange }: Props) {
  const { t } = useTranslation("contest");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState(version.revision);
  const dirty = Object.keys(draft).length > 0;
  const conflict = dirty && revision !== version.revision;
  function edit(key: string, value: string) {
    onDirtyChange(true);
    if (!dirty) setRevision(version.revision);
    setDraft(previous => ({ ...previous, [key]: value }));
  }
  function clearDraft() {
    setDraft({});
    onDirtyChange(false);
  }
  async function submit() {
    if (await save(draft, revision)) clearDraft();
  }
  return (
    <div className={styles.fields}>
      {Object.entries(question.fields).filter(([, source]) => source.trim()).map(([key, source]) => {
        const label = key.startsWith("option_")
          ? t("translations.option", { n: Number(key.slice(7)) + 1 })
          : t(`translations.fields.${key}`, key);
        const suggestion = version.suggestions[key];
        return (
          <div key={key} className={styles.field}>
            <details><summary>{t("translations.sourceField", { field: label })}</summary><p>{source}</p></details>
            <TextArea label={label} lang={version.language} disabled={disabled}
              value={draft[key] ?? version.fields[key] ?? ""}
              onChange={event => edit(key, event.target.value)} />
            {version.stale_fields.includes(key) && (
              <div className={styles.review}>
                <span>{t("translations.sourceChanged")}</span>
                {suggestion != null && <>
                  <p lang={version.language}>{suggestion}</p>
                  <Button size="sm" disabled={disabled} onClick={() => edit(key, suggestion)}>{t("translations.useSuggestion")}</Button>
                </>}
                {version.fields[key] && <Button size="sm" disabled={disabled} onClick={() => edit(key, version.fields[key])}>
                  {t("translations.keep")}
                </Button>}
              </div>
            )}
          </div>
        );
      })}
      {dirty && <div className={styles.actions}>
        {conflict && <span role="alert">{t("translations.conflict")}</span>}
        <Button size="sm" disabled={disabled} onClick={clearDraft}>{t("translations.discard")}</Button>
        <Button size="sm" kind="primary" disabled={disabled || conflict || Object.values(draft).some(value => !value.trim())}
          onClick={() => void submit()}>{t("translations.save")}</Button>
      </div>}
    </div>
  );
}
