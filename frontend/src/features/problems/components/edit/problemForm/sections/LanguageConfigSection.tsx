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
        title="程式語言設定"
        action={
          <Tag tone="accent">
            {enabledCount} / {languages.length} 已啟用
          </Tag>
        }
      >
        <Accordion
          label="程式語言設定"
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
                    {isEnabled ? "啟用" : "停用"}
                  </StatusIndicator>
                </span>
              ),
              content: (
                <div className={styles.languageContent}>
                  <label className={styles.languageSwitch}>
                    <Switch
                      id={`lang-toggle-${lang.id}`}
                      checked={isEnabled}
                      label={`啟用 ${lang.label}`}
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
                    啟用此語言
                  </label>

                  {isEnabled && (
                    <div className={styles.templateEditor}>
                      <span className={styles.editorLabel}>範本程式碼</span>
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
                                  ariaLabel: `範本程式碼 ${lang.label}`,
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

      <Section title="關鍵字限制">
        <KeywordField name="requiredKeywords" label="必須使用" />
        <KeywordField name="forbiddenKeywords" label="禁止使用" />
      </Section>
    </>
  );
};

function KeywordField({ name, label }: {
  name: "requiredKeywords" | "forbiddenKeywords";
  label: string;
}) {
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
    <ChoiceSummary label={label} values={keywords} empty="無限制">
      <div className={styles.keywordInput}>
        <TextInput
          id={required ? "new-required-keyword" : "new-forbidden-keyword"}
          label={label}
          hideLabel
          placeholder="輸入關鍵字"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              add();
            }
          }}
        />
        <IconButton label={`新增「${label}」關鍵字`} disabled={!draft.trim()} onClick={add}>
          <Add size={16} />
        </IconButton>
      </div>
      {keywords.length > 0 && <div className={styles.keywordTags}>
        {keywords.map((keyword, index) => (
          <Tag key={index} tone={required ? "success" : "danger"} dismissLabel={`移除 ${keyword}`}
            onDismiss={() => change(keywords.filter((_, i) => i !== index))}>
            {keyword}
          </Tag>
        ))}
      </div>}
    </ChoiceSummary>
  );
}

export default LanguageConfigSection;
