import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { TextInput, TextArea } from "@popcornt/ui";
import type { QuestionBank } from "@/core/entities/question-bank.entity";
import { useGeneralSettingsDraft } from "@/shared/hooks/useGeneralSettingsDraft";
import { useToast } from "@/shared/contexts/ToastContext";
import { FormSection, ActionRow } from "@/shared/ui/kit";
import { SettingsImageUpload } from "@/shared/ui/image";
import { EntityIconPicker } from "@/shared/ui/avatar";
import { effectiveCoverUrl } from "@/shared/ui/image/coverUrl";
import { update as updateQuestionBank, uploadCover } from "@/infrastructure/api/repositories/questionBank.repository";

interface QuestionBankSettingsGeneralPanelProps {
  bank: QuestionBank;
  onRefresh: () => Promise<void>;
}

export const QuestionBankSettingsGeneralPanel: React.FC<
  QuestionBankSettingsGeneralPanelProps
> = ({ bank, onRefresh }) => {
  const { t } = useTranslation("common");
  const { showToast } = useToast();

  const { fields, changeField, icon, chooseIcon } = useGeneralSettingsDraft(
    bank,
    updateQuestionBank,
    onRefresh,
    (error) => showToast({ kind: "error", title: t("message.error"), subtitle: error.message }),
  );
  const [coverPreview, setCoverPreview] = useState(effectiveCoverUrl(bank.coverUrl) ?? "");
  const [uploadingCover, setUploadingCover] = useState(false);
  useEffect(() => setCoverPreview(effectiveCoverUrl(bank.coverUrl) ?? ""), [bank.id, bank.coverUrl]);

  async function saveCover(input: File | string | null) {
    const removing = input === null;
    const value = typeof input === "string" ? input.trim() : input;
    if (value === "") return false;
    setUploadingCover(true);
    try {
      let url: string;
      if (typeof value === "string" || value === null) {
        url = value ?? "";
        await updateQuestionBank(bank.id, { cover_url: url });
      } else {
        url = await uploadCover(bank.id, value);
      }
      setCoverPreview(url);
      showToast({
        kind: "success",
        title: t("message.success"),
        subtitle: removing
          ? t("questionBank.coverRemoved", "封面已移除")
          : t("questionBank.coverUpdated", "封面已更新"),
      });
      await onRefresh();
      return true;
    } catch (error) {
      showToast({
        kind: "error",
        title: t("message.error"),
        subtitle: error instanceof Error ? error.message : undefined,
      });
      return false;
    } finally {
      setUploadingCover(false);
    }
  }

  return (
    <>
      <FormSection title={t("questionBank.basicInfo", "基本資訊")}>
        <TextInput
          id="bank-name-setting"
          label={t("questionBank.bankName", "題庫名稱")}
          hint={t("questionBank.bankNameDesc", "顯示在題庫列表和頁首的名稱")}
          value={fields.name}
          onChange={(event) => changeField("name", event.target.value)}
        />
        <TextArea
          id="bank-description-setting"
          label={t("questionBank.description", "題庫描述")}
          hint={t("questionBank.descriptionDesc", "簡短描述，出現在題庫概覽頁面")}
          value={fields.description}
          onChange={(event) => changeField("description", event.target.value)}
          rows={3}
        />
      </FormSection>

      <FormSection title={t("entityIcon.label")}>
        <EntityIconPicker
          label={t("entityIcon.label")}
          name={fields.name}
          value={icon}
          onChange={chooseIcon}
        />
      </FormSection>

      <FormSection
        title={t("questionBank.coverImage", "封面圖片")}
        description={t("questionBank.coverImageDesc", "顯示於題庫概覽頁首背景")}
      >
        <SettingsImageUpload
          key={bank.id}
          shape="cover"
          value={coverPreview}
          alt={t("questionBank.coverImage", "封面圖片")}
          disabled={uploadingCover}
          onSave={saveCover}
        />
      </FormSection>

      <FormSection title={t("questionBank.otherInfo", "其他資訊")}>
        <ActionRow label={t("questionBank.category", "分類")}>
          <span>
            {bank.category === "coding"
              ? t("questionBank.categoryCoding", "程式題")
              : t("questionBank.categoryExam", "考卷題")}
          </span>
        </ActionRow>
        <ActionRow label={t("questionBank.createdAt", "建立時間")}>
          <span>{bank.createdAt ? new Date(bank.createdAt).toLocaleString() : "—"}</span>
        </ActionRow>
      </FormSection>
    </>
  );
};
