import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { TextInput, TextArea } from "@carbon/react";
import type { QuestionBank } from "@/core/entities/question-bank.entity";
import { useGeneralSettingsDraft } from "@/shared/hooks/useGeneralSettingsDraft";
import { useEntityIconSetting } from "@/shared/hooks/useEntityIconSetting";
import { useToast } from "@/shared/contexts/ToastContext";
import { Section, FieldRow, ActionRow } from "@/shared/layout/SettingsPanel";
import { ImageEditDialog } from "@/shared/ui/image";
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

  const { fields, changeField } = useGeneralSettingsDraft(
    bank,
    async (values) => {
      await updateQuestionBank(bank.id, values);
      await onRefresh();
    },
    (error) => showToast({ kind: "error", title: t("message.error"), subtitle: error.message }),
  );
  const { icon, choose: chooseIcon } = useEntityIconSetting(
    bank.id,
    bank.icon ?? "",
    async (next) => {
      await updateQuestionBank(bank.id, { icon: next });
      await onRefresh();
    },
    (error) => showToast({ kind: "error", title: t("message.error"), subtitle: error.message }),
  );
  const [coverPreview, setCoverPreview] = useState(effectiveCoverUrl(bank.coverUrl) ?? "");
  const [uploadingCover, setUploadingCover] = useState(false);
  useEffect(() => setCoverPreview(effectiveCoverUrl(bank.coverUrl) ?? ""), [bank.id, bank.coverUrl]);

  const handleCoverUpload = async (file: File) => {
    setUploadingCover(true);
    try {
      const url = await uploadCover(bank.id, file);
      setCoverPreview(url);
      showToast({
        kind: "success",
        title: t("message.success"),
        subtitle: t("questionBank.coverUpdated", "封面已更新"),
      });
      await onRefresh();
    } catch (error) {
      showToast({
        kind: "error",
        title: t("message.error"),
        subtitle: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleCoverUrlSubmit = async (urlInput: string) => {
    const url = urlInput.trim();
    if (!url) return;
    setUploadingCover(true);
    try {
      await updateQuestionBank(bank.id, { cover_url: url });
      setCoverPreview(url);
      showToast({
        kind: "success",
        title: t("message.success"),
        subtitle: t("questionBank.coverUpdated", "封面已更新"),
      });
      await onRefresh();
    } catch (error) {
      showToast({
        kind: "error",
        title: t("message.error"),
        subtitle: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleRemoveCover = async () => {
    try {
      await updateQuestionBank(bank.id, { cover_url: "" });
      setCoverPreview("");
      showToast({
        kind: "success",
        title: t("message.success"),
        subtitle: t("questionBank.coverRemoved", "封面已移除"),
      });
      await onRefresh();
    } catch (error) {
      showToast({
        kind: "error",
        title: t("message.error"),
        subtitle: error instanceof Error ? error.message : undefined,
      });
    }
  };

  return (
    <>
      <Section title={t("questionBank.basicInfo", "基本資訊")}>
        <FieldRow
          label={t("questionBank.bankName", "題庫名稱")}
          description={t("questionBank.bankNameDesc", "顯示在題庫列表和頁首的名稱")}
          descriptionId="bank-name-setting-help"
        >
          <TextInput
            id="bank-name-setting"
            aria-describedby="bank-name-setting-help"
            labelText={t("questionBank.bankName", "題庫名稱")}
            hideLabel
            value={fields.name}
            onChange={(event) => changeField("name", event.target.value)}
          />
        </FieldRow>
        <FieldRow
          label={t("questionBank.description", "題庫描述")}
        >
          <TextArea
            id="bank-description-setting"
            helperText={t("questionBank.descriptionDesc", "簡短描述，出現在題庫概覽頁面")}
            labelText={t("questionBank.description", "題庫描述")}
            hideLabel
            value={fields.description}
            onChange={(event) => changeField("description", event.target.value)}
            rows={3}
          />
        </FieldRow>
        <FieldRow label={t("entityIcon.label")}>
          <EntityIconPicker
            label={t("entityIcon.label")}
            name={fields.name}
            identity={bank.id}
            value={icon}
            onChange={chooseIcon}
          />
        </FieldRow>
        <FieldRow
          label={t("questionBank.coverImage", "封面圖片")}
          description={t("questionBank.coverImageDesc", "顯示於題庫概覽頁首背景")}
        >
          <ImageEditDialog
            variant="cover"
            previewUrl={coverPreview || undefined}
            alt="question bank cover"
            emptyLabel={t("questionBank.addCover", "新增封面")}
            modalHeading={t("questionBank.editCover", "編輯封面")}
            urlPlaceholder="https://images.unsplash.com/..."
            uploadLabel={t("questionBank.uploadFile", "上傳檔案")}
            removeLabel={t("questionBank.removeCover", "移除封面")}
            applyLabel={t("button.apply", "套用")}
            dropzoneLabel={t("questionBank.coverDropzoneTitle", "拖曳圖片到此處")}
            dropzoneHint={t("questionBank.coverDropzoneHint", "支援 png / jpg / webp")}
            disabled={uploadingCover}
            onUpload={handleCoverUpload}
            onApplyUrl={handleCoverUrlSubmit}
            onRemove={coverPreview ? handleRemoveCover : undefined}
          />
        </FieldRow>
      </Section>

      <Section title={t("questionBank.otherInfo", "其他資訊")}>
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
      </Section>
    </>
  );
};
