import { useTranslation } from "react-i18next";
import React, { useState, useCallback } from "react";
import { useFormContext, Controller } from "react-hook-form";
import { Accordion, Add, IconButton } from "@popcornt/ui";
import { Tag, StatusIndicator, Switch, TextInput } from "@/shared/ui/kit";
import Editor from "@monaco-editor/react";
import { EditorReady } from "@/shared/ui/editor/EditorReady";
import {
  DEFAULT_TEMPLATES,
  LANGUAGE_OPTIONS,
} from "@/features/problems/constants/codeTemplates";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import { useProblemEdit } from "@/features/problems/contexts/ProblemEditContext";
import { ChoiceSummary } from "./ChoiceSummary";
import { Section } from "@/shared/layout/SettingsPanel";
import styles from "./LanguageConfigSection.module.scss";

const LanguageConfigSection: React.FC = () => {
  const { t } = useTranslation("problem");
  const { control, watch, setValue, getValues } = useFormContext<ProblemFormSchema>();
  const { handleFieldChange } = useProblemEdit();

  const languageConfigs = watch("languageConfigs", []);

  const triggerLanguageConfigSave = useCallback(() => {
    handleFieldChange("languageConfigs", getValues("languageConfigs"));
  }, [getValues, handleFieldChange]);

  // Count enabled languages
  const languages = [...LANGUAGE_OPTIONS, ...languageConfigs
    .filter(config => !LANGUAGE_OPTIONS.some(option => option.id === config.language))
    .map(config => ({ id: config.language, label: config.language === "python" ? "Python" : config.language, icon: config.language }))];
  const enabledCount = languageConfigs.filter((lc) => lc?.isEnabled !== false).length;

  return (
    <>
      <Section
        title={t("editor.languages")}
        action={
          <Tag tone="accent">
            {t("editor.count", { count: enabledCount, total: languages.length })}
          </Tag>
        }
      >
        <Accordion
          label={t("editor.languages")}
          keepMounted
          multiple
          items={languages.map((lang) => {
            const langIndex = languageConfigs.findIndex(config => config.language === lang.id);
            const config = languageConfigs[langIndex];
            const isEnabled = !!config && config.isEnabled !== false;

            return {
              id: lang.id,
              summary: (
                <span className={styles.accordionTitle}>
                  <span>{lang.label}</span>
                  <StatusIndicator tone={isEnabled ? "success" : "neutral"}>
                    {isEnabled ? t("editor.enabled") : t("editor.disabled")}
                  </StatusIndicator>
                </span>
              ),
              content: (
                <div className={styles.languageContent}>
                  <label className={styles.languageSwitch}>
                    <Switch
                      id={`lang-toggle-${lang.id}`}
                      checked={isEnabled}
                      label={t("editor.enable", { name: lang.label })}
                      onChange={(checked) => {
                        if (config) {
                          setValue(`languageConfigs.${langIndex}.isEnabled`, checked, { shouldDirty: true });
                        } else {
                          setValue("languageConfigs", [
                            ...(getValues("languageConfigs") ?? []),
                            {
                              language: lang.id,
                              isEnabled: checked,
                              templateCode: DEFAULT_TEMPLATES[lang.id] ?? "",
                            },
                          ], { shouldDirty: true });
                        }
                        triggerLanguageConfigSave();
                      }}
                    />
                    {t("editor.enableLanguage")}
                  </label>

                  {isEnabled && (
                    <div className={styles.templateEditor}>
                      <span className={styles.editorLabel}>{t("editor.template")}</span>
                      <Controller
                        name={`languageConfigs.${langIndex}.templateCode`}
                        control={control}
                        render={({ field }) => (
                          <div className={styles.editorWrapper}>
                            <EditorReady>
                              <Editor
                                height="180px"
                                language={lang.id}
                                value={field.value ?? DEFAULT_TEMPLATES[lang.id] ?? ""}
                                theme="vs-dark"
                                onChange={(value) => {
                                  field.onChange(value ?? "");
                                  triggerLanguageConfigSave();
                                }}
                                options={{
                                  ariaLabel: `${t("editor.template")} ${lang.label}`,
                                  minimap: { enabled: false },
                                  fontSize: 13,
                                  scrollBeyondLastLine: false,
                                  automaticLayout: true,
                                  fontLigatures: false,
                                  lineNumbers: "on",
                                  padding: { top: 8, bottom: 8 },
                                  fontFamily:
                                    "'JetBrains Mono NL', 'SF Mono', 'Menlo', 'Consolas', monospace",
                                }}
                              />
                            </EditorReady>
                          </div>
                        )}
                      />
                    </div>
                  )}
                </div>
              ),
            };
          })}
        />
      </Section>

      <Section title={t("editor.keywords")}>
        <KeywordField name="requiredKeywords" label={t("editor.required")} />
        <KeywordField name="forbiddenKeywords" label={t("editor.forbidden")} />
      </Section>
    </>
  );
};

function KeywordField({ name, label }: {
  name: "requiredKeywords" | "forbiddenKeywords";
  label: string;
}) {
  const { t } = useTranslation("problem");
  const { watch, setValue } = useFormContext<ProblemFormSchema>();
  const { handleFieldChange } = useProblemEdit();
  const [draft, setDraft] = useState("");
  const keywords = watch(name) ?? [];
  const required = name === "requiredKeywords";

  const change = (next: string[]) => {
    setValue(name, next, { shouldDirty: true });
    handleFieldChange(name, next);
  };
  const add = () => {
    const value = draft.trim();
    if (!value) return;
    change([...keywords, value]);
    setDraft("");
  };

  return (
    <ChoiceSummary label={label} values={keywords} empty={t("editor.noLimit")}>
      <div className={styles.keywordInput}>
        <TextInput
          id={required ? "new-required-keyword" : "new-forbidden-keyword"}
          label={label}
          hideLabel
          placeholder={t("editor.keyword")}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              add();
            }
          }}
        />
        <IconButton label={t("editor.addKeyword", { name: label })} disabled={!draft.trim()} onClick={add}>
          <Add size={16} />
        </IconButton>
      </div>
      {keywords.length > 0 && <div className={styles.keywordTags}>
        {keywords.map((keyword, index) => (
          <Tag key={index} tone={required ? "success" : "danger"} dismissLabel={t("editor.remove", { name: keyword })}
            onDismiss={() => change(keywords.filter((_, i) => i !== index))}>
            {keyword}
          </Tag>
        ))}
      </div>}
    </ChoiceSummary>
  );
}

export default LanguageConfigSection;
