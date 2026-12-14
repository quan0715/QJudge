import React, { useState, useCallback } from "react";
import { useFormContext, Controller } from "react-hook-form";
import { TextInput, Button, Layer, Accordion, AccordionItem } from "@carbon/react";
import { Tag, StatusIndicator, Switch } from "@/shared/ui/kit";
import { Add } from "@carbon/icons-react";
import Editor from "@monaco-editor/react";
import { EditorReady } from "@/shared/ui/editor/EditorReady";
import {
  DEFAULT_TEMPLATES,
  LANGUAGE_OPTIONS,
} from "@/features/problems/constants/codeTemplates";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import { useProblemEdit } from "@/features/problems/contexts/ProblemEditContext";
import { Section, FieldRow } from "@/shared/layout/SettingsPanel";
import styles from "./LanguageConfigSection.module.scss";

/**
 * LanguageConfigSection - Clean Carbon-based language and restriction settings
 * 
 * Features:
 * - Accordion for each language with toggle and code editor
 * - Clean keyword management with tags
 * - Auto-save integration
 */
const LanguageConfigSection: React.FC = () => {
  const { control, watch, setValue, getValues } = useFormContext<ProblemFormSchema>();
  const { handleFieldChange } = useProblemEdit();

  const languageConfigs = watch("languageConfigs") || [];
  const forbiddenKeywords = watch("forbiddenKeywords") || [];
  const requiredKeywords = watch("requiredKeywords") || [];

  // Keyword input state
  const [newForbiddenKeyword, setNewForbiddenKeyword] = useState("");
  const [newRequiredKeyword, setNewRequiredKeyword] = useState("");

  // Trigger auto-save for language configs
  const triggerLanguageConfigSave = useCallback(() => {
    setTimeout(() => {
      const currentConfigs = getValues("languageConfigs");
      handleFieldChange("languageConfigs", currentConfigs);
    }, 0);
  }, [getValues, handleFieldChange]);

  // Trigger auto-save for keywords
  const triggerKeywordsSave = useCallback((field: "forbiddenKeywords" | "requiredKeywords") => {
    setTimeout(() => {
      const currentKeywords = getValues(field);
      handleFieldChange(field, currentKeywords);
    }, 0);
  }, [getValues, handleFieldChange]);

  // Add required keyword
  const addRequiredKeyword = useCallback(() => {
    if (newRequiredKeyword.trim()) {
      const updated = [...requiredKeywords, newRequiredKeyword.trim()];
      setValue("requiredKeywords", updated);
      setNewRequiredKeyword("");
      triggerKeywordsSave("requiredKeywords");
    }
  }, [newRequiredKeyword, requiredKeywords, setValue, triggerKeywordsSave]);

  // Remove required keyword
  const removeRequiredKeyword = useCallback((index: number) => {
    const updated = requiredKeywords.filter((_, i) => i !== index);
    setValue("requiredKeywords", updated);
    triggerKeywordsSave("requiredKeywords");
  }, [requiredKeywords, setValue, triggerKeywordsSave]);

  // Add forbidden keyword
  const addForbiddenKeyword = useCallback(() => {
    if (newForbiddenKeyword.trim()) {
      const updated = [...forbiddenKeywords, newForbiddenKeyword.trim()];
      setValue("forbiddenKeywords", updated);
      setNewForbiddenKeyword("");
      triggerKeywordsSave("forbiddenKeywords");
    }
  }, [newForbiddenKeyword, forbiddenKeywords, setValue, triggerKeywordsSave]);

  // Remove forbidden keyword
  const removeForbiddenKeyword = useCallback((index: number) => {
    const updated = forbiddenKeywords.filter((_, i) => i !== index);
    setValue("forbiddenKeywords", updated);
    triggerKeywordsSave("forbiddenKeywords");
  }, [forbiddenKeywords, setValue, triggerKeywordsSave]);

  // Count enabled languages
  const languages = [...LANGUAGE_OPTIONS, ...languageConfigs
    .filter(config => !LANGUAGE_OPTIONS.some(option => option.id === config.language))
    .map(config => ({ id: config.language, label: config.language, icon: config.language }))];
  const enabledCount = languageConfigs.filter((lc) => lc?.isEnabled !== false).length;

  return (
    <>
      <Section
        title="程式語言設定"
        description="設定此題目可使用的程式語言，以及每種語言的範本程式碼"
        action={
          <Tag tone="accent">
            {enabledCount} / {languages.length} 已啟用
          </Tag>
        }
      >
        <Accordion align="start" className={styles.languageAccordion}>
          {languages.map((lang) => {
            const langIndex = languageConfigs.findIndex(config => config.language === lang.id);
            const config = languageConfigs[langIndex];
            const isEnabled = !!config && config.isEnabled !== false;

            return (
              <AccordionItem
                key={lang.id}
                title={
                  <div className={styles.accordionTitle}>
                    <span>{lang.label}</span>
                    <StatusIndicator tone={isEnabled ? "success" : "neutral"}>
                      {isEnabled ? "啟用" : "停用"}
                    </StatusIndicator>
                  </div>
                }
              >
                <Layer className={styles.languageContent}>
                  {config ? (
                    <Controller
                      name={`languageConfigs.${langIndex}.isEnabled`}
                      control={control}
                      render={({ field }) => (
                        <label className={styles.languageSwitch}>
                          <Switch
                            id={`lang-toggle-${lang.id}`}
                            checked={isEnabled}
                            onChange={(checked) => {
                              field.onChange(checked)
                              triggerLanguageConfigSave()
                            }}
                            label={`啟用 ${lang.label}`}
                          />
                          啟用此語言
                        </label>
                      )}
                    />
                  ) : (
                    // Not registered: a missing language only joins the list once it is turned on.
                    <label className={styles.languageSwitch}>
                      <Switch
                        id={`lang-toggle-${lang.id}`}
                        checked={false}
                        onChange={(checked) => {
                          setValue("languageConfigs", [
                            ...getValues("languageConfigs"),
                            {
                              language: lang.id,
                              isEnabled: checked,
                              templateCode: DEFAULT_TEMPLATES[lang.id] ?? "",
                            },
                          ])
                          triggerLanguageConfigSave()
                        }}
                        label={`啟用 ${lang.label}`}
                      />
                      啟用此語言
                    </label>
                  )}

                  {isEnabled && (
                    <div className={styles.templateEditor}>
                      <label className={styles.editorLabel}>範本程式碼</label>
                      <Controller
                        name={`languageConfigs.${langIndex}.templateCode`}
                        control={control}
                        render={({ field }) => (
                          <div className={styles.editorWrapper}>
                            <EditorReady>
                              <Editor
                                height="180px"
                                language={lang.id === "cpp" ? "cpp" : lang.id}
                                value={field.value ?? DEFAULT_TEMPLATES[lang.id] ?? ""}
                                theme="vs-dark"
                                onChange={(value) => {
                                  field.onChange(value || "");
                                }}
                                onMount={(editor) => {
                                  editor.onDidBlurEditorWidget(() => {
                                    triggerLanguageConfigSave();
                                  });
                                }}
                                options={{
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
                </Layer>
              </AccordionItem>
            );
          })}
        </Accordion>
      </Section>

      <Section
        title="關鍵字限制"
        description="設定學生提交的程式碼中必須包含或禁止使用的關鍵字"
      >
        <FieldRow label="必須使用" description="提交程式碼必須包含這些關鍵字才能通過">
          <div className={styles.keywordField}>
            <div className={styles.keywordInput}>
              <TextInput
                id="new-required-keyword"
                labelText=""
                placeholder="輸入關鍵字後按 Enter..."
                value={newRequiredKeyword}
                onChange={(e) => setNewRequiredKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addRequiredKeyword();
                  }
                }}
              />
              <Button
                kind="ghost"
                size="md"
                hasIconOnly
                renderIcon={Add}
                iconDescription="新增"
                onClick={addRequiredKeyword}
              />
            </div>
            <div className={styles.keywordTags}>
              {requiredKeywords.length === 0 ? (
                <span className={styles.keywordEmpty}>尚無限制</span>
              ) : (
                requiredKeywords.map((kw, index) => (
                  <Tag key={index} onDismiss={() => removeRequiredKeyword(index)} dismissLabel={`移除 ${kw}`} tone="success">
                    {kw}
                  </Tag>
                ))
              )}
            </div>
          </div>
        </FieldRow>

        <FieldRow label="禁止使用" description="提交程式碼不可包含這些關鍵字，否則判定為違規">
          <div className={styles.keywordField}>
            <div className={styles.keywordInput}>
              <TextInput
                id="new-forbidden-keyword"
                labelText=""
                placeholder="輸入關鍵字後按 Enter..."
                value={newForbiddenKeyword}
                onChange={(e) => setNewForbiddenKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addForbiddenKeyword();
                  }
                }}
              />
              <Button
                kind="ghost"
                size="md"
                hasIconOnly
                renderIcon={Add}
                iconDescription="新增"
                onClick={addForbiddenKeyword}
              />
            </div>
            <div className={styles.keywordTags}>
              {forbiddenKeywords.length === 0 ? (
                <span className={styles.keywordEmpty}>尚無限制</span>
              ) : (
                forbiddenKeywords.map((kw, index) => (
                  <Tag key={index} onDismiss={() => removeForbiddenKeyword(index)} dismissLabel={`移除 ${kw}`} tone="danger">
                    {kw}
                  </Tag>
                ))
              )}
            </div>
          </div>
        </FieldRow>
      </Section>
    </>
  );
};

export default LanguageConfigSection;
