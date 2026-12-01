import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, TextInput, TextArea } from "@carbon/react";
import { isClassroomOwnerRole, type ClassroomDetail } from "@/core/entities/classroom.entity";
import { useGeneralSettingsDraft } from "@/shared/hooks/useGeneralSettingsDraft";
import { useToast } from "@/shared/contexts/ToastContext";
import { Section, FieldRow, ActionRow } from "@/shared/layout/SettingsPanel";
import { ImageEditDialog } from "@/shared/ui/image";
import { PRESET_COVER_IMAGES } from "@/shared/ui/image/presetCoverImages";
import {
  updateClassroom,
  uploadClassroomCover,
} from "@/infrastructure/api/repositories/classroom.repository";
import { CLASSROOM_ICON_OPTIONS } from "../constants/classroomIcons";

interface ClassroomSettingsGeneralPanelProps {
  classroom: ClassroomDetail;
  onRefresh: () => Promise<void>;
  onOpenDeleteConfirm: () => void;
}

export const ClassroomSettingsGeneralPanel: React.FC<ClassroomSettingsGeneralPanelProps> = ({
  classroom,
  onRefresh,
  onOpenDeleteConfirm,
}) => {
  const { t } = useTranslation("classroom");
  const { t: tc } = useTranslation("common");
  const { showToast } = useToast();
  const canDeleteClassroom = isClassroomOwnerRole(classroom.currentUserRole);

  const { fields, changeField } = useGeneralSettingsDraft(
    classroom,
    async (values) => {
      await updateClassroom(classroom.id, values);
      await onRefresh();
    },
    (error) => showToast({ kind: "error", title: t("settingsSaveFailed"), subtitle: error.message }),
  );
  const [coverPreview, setCoverPreview] = useState(classroom.coverUrl ?? "");
  const [uploadingCover, setUploadingCover] = useState(false);
  useEffect(() => setCoverPreview(classroom.coverUrl ?? ""), [classroom.id, classroom.coverUrl]);

  const handleCoverUpload = async (file: File) => {
    setUploadingCover(true);
    try {
      const url = await uploadClassroomCover(classroom.id, file);
      setCoverPreview(url);
      showToast({ kind: "success", title: t("coverUploaded") });
      await onRefresh();
    } catch (error) {
      showToast({
        kind: "error",
        title: t("coverUploadFailed"),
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
      await updateClassroom(classroom.id, { cover_url: url });
      setCoverPreview(url);
      showToast({ kind: "success", title: t("coverUploaded") });
      await onRefresh();
    } catch (error) {
      showToast({
        kind: "error",
        title: t("coverUploadFailed"),
        subtitle: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleRemoveCover = async () => {
    try {
      await updateClassroom(classroom.id, { cover_url: "" });
      setCoverPreview("");
      showToast({ kind: "success", title: t("coverRemoved") });
      await onRefresh();
    } catch (error) {
      showToast({
        kind: "error",
        title: t("coverRemoveFailed"),
        subtitle: error instanceof Error ? error.message : undefined,
      });
    }
  };

  return (
    <>
      <Section title={t("basicInfo")}>
        <FieldRow label={t("name")}>
          <TextInput
            id="classroom-settings-name"
            data-testid="classroom-settings-name"
            hideLabel
            labelText={t("name")}
            value={fields.name}
            onChange={(event) => changeField("name", event.target.value)}
          />
        </FieldRow>
        <FieldRow label={t("description")}>
          <TextArea
            id="classroom-settings-description"
            data-testid="classroom-settings-description"
            hideLabel
            labelText={t("description")}
            value={fields.description}
            onChange={(event) => changeField("description", event.target.value)}
            rows={4}
          />
        </FieldRow>
        <FieldRow label={t("icon")}>
          <div className="classroom-icon-picker">
            {CLASSROOM_ICON_OPTIONS.map((opt) => {
              const isSelected = fields.icon === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  data-testid={`classroom-icon-${opt.key}`}
                  className={`classroom-icon-picker__item${isSelected ? " classroom-icon-picker__item--active" : ""}`}
                  title={opt.label}
                  onClick={() => changeField("icon", opt.key)}
                >
                  <opt.Icon size={20} />
                </button>
              );
            })}
          </div>
        </FieldRow>
        <FieldRow label={t("coverImage")}>
          <ImageEditDialog
            variant="cover"
            previewUrl={coverPreview || undefined}
            alt="classroom cover"
            emptyLabel={t("addCover")}
            modalHeading={t("editCover")}
            urlPlaceholder="https://images.unsplash.com/..."
            uploadLabel={t("uploadFile")}
            removeLabel={t("removeCover")}
            applyLabel={tc("apply")}
            dropzoneLabel={t("coverDropzoneTitle")}
            dropzoneHint={t("coverDropzoneHint")}
            disabled={uploadingCover}
            galleryImages={PRESET_COVER_IMAGES}
            onUpload={handleCoverUpload}
            onApplyUrl={handleCoverUrlSubmit}
            onRemove={coverPreview ? handleRemoveCover : undefined}
            triggerDataTestId="classroom-cover-edit-trigger"
            fileInputDataTestId="classroom-cover-file-input"
          />
        </FieldRow>
      </Section>

      <Section title={t("otherInfo")}>
        <ActionRow label={t("owner")}>
          <span>{classroom.ownerUsername}</span>
        </ActionRow>
        <ActionRow label={t("createdAt")}>
          <span>{new Date(classroom.createdAt).toLocaleString()}</span>
        </ActionRow>
        <ActionRow label={t("updatedAt")}>
          <span>{new Date(classroom.updatedAt).toLocaleString()}</span>
        </ActionRow>
      </Section>

      {canDeleteClassroom && (
        <Section title={t("deleteClassroom", "刪除教室")}>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button
              kind="danger--tertiary"
              size="sm"
              data-testid="classroom-settings-open-delete"
              onClick={onOpenDeleteConfirm}
            >
              {t("deleteClassroom", "刪除教室")}
            </Button>
          </div>
        </Section>
      )}
    </>
  );
};
