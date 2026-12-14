import React, { useMemo, useState } from "react";
import { Tabs } from "@/shared/ui/kit";
import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { ProblemPreview } from "@/shared/ui/problem";
import type { ProblemFormSchema } from "../../forms/problemFormSchema";
import { formSchemaToPreview } from "../../forms/problemPreviewAdapter";
import BasicInfoSection from "../edit/problemForm/sections/BasicInfoSection";
import ContentSection from "../edit/problemForm/sections/ContentSection";
import TestCasesSection from "../edit/problemForm/sections/TestCasesSection";
import LanguageConfigSection from "../edit/problemForm/sections/LanguageConfigSection";
import "./CodingProblemEditorShell.scss";
import styles from "./CodingProblemEditor.module.scss";

interface CodingProblemEditorProps {
  scoring?: React.ReactNode;
  showTags?: boolean;
}

export default function CodingProblemEditor({ scoring, showTags = true }: CodingProblemEditorProps) {
  const { t } = useTranslation("contest");
  const [activeTab, setActiveTab] = useState("basic");
  return (
    <Tabs
      size="sm"
      label={t("examEditor.problemEditTabs", "題目編輯分頁")}
      current={activeTab}
      onSelect={setActiveTab}
      tabs={[
        { key: "basic", label: t("examEditor.tabBasicInfo", "基本資訊") },
        { key: "content", label: t("examEditor.tabContent", "題目內容") },
        { key: "tests", label: scoring ? t("examEditor.tabTestCasesAndScoring", "測資與配分") : t("common:questionBank.testCases", "測試資料") },
        { key: "language", label: t("examEditor.tabCodeSettings", "撰寫設定") },
        { key: "preview", label: t("examEditor.tabPreview", "預覽") },
      ]}
      panels={{
        basic: <div className={styles.tabPanel}><BasicInfoSection showTags={showTags} /></div>,
        content: <div className={styles.tabPanel}><ContentSection /></div>,
        tests: <div className={styles.tabPanel}>{scoring}<TestCasesSection /></div>,
        language: <div className={styles.tabPanel}><LanguageConfigSection /></div>,
        preview: <div className={styles.tabPanel}><PreviewTab /></div>,
      }}
    />
  );
}

const PreviewTab: React.FC = () => {
  const { control } = useFormContext<ProblemFormSchema>();
  const formValues = useWatch({ control });
  const previewData = useMemo(
    () => formSchemaToPreview(formValues as ProblemFormSchema),
    [formValues],
  );
  return <ProblemPreview problem={previewData} />;
};

