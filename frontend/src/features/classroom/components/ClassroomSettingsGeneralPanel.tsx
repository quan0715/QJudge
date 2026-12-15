import React from "react";
import { useTranslation } from "react-i18next";
import { isClassroomTeacherRole, type ClassroomDetail } from "@/core/entities/classroom.entity";
import { useGeneralSettingsDraft } from "@/shared/hooks/useGeneralSettingsDraft";
import { useToast } from "@/shared/contexts/ToastContext";
import { EntityIconPicker } from "@/shared/ui/avatar";
import { ActionRow, Button, FormSection } from "@/shared/ui/kit";
import { TextArea, TextInput } from "@popcornt/ui";
import { updateClassroom } from "@/infrastructure/api/repositories/classroom.repository";

interface ClassroomSettingsGeneralPanelProps {
  classroom: ClassroomDetail;
  archiveLabel?: string;
  onRefresh: () => Promise<void>;
  onOpenDeleteConfirm: () => void;
}

export const ClassroomSettingsGeneralPanel: React.FC<ClassroomSettingsGeneralPanelProps> = ({
  classroom,
  archiveLabel,
  onRefresh,
  onOpenDeleteConfirm,
}) => {
  const { t } = useTranslation("classroom");
  const { t: tc } = useTranslation("common");
  const { showToast } = useToast();
  const canDeleteClassroom = isClassroomTeacherRole(classroom.currentUserRole);

  const { fields, changeField, icon, chooseIcon } = useGeneralSettingsDraft(
    classroom,
    updateClassroom,
    onRefresh,
    (error) => showToast({ kind: "error", title: t("settingsSaveFailed"), subtitle: error.message }),
  );
  return (
    <>
      <FormSection as="h2" title={t("basicInfo")}>
        <TextInput
          id="classroom-settings-name"
          data-testid="classroom-settings-name"
          label={t("name")}
          value={fields.name}
          onChange={(event) => changeField("name", event.target.value)}
        />
        <TextArea
          id="classroom-settings-description"
          data-testid="classroom-settings-description"
          label={t("description")}
          value={fields.description}
          onChange={(event) => changeField("description", event.target.value)}
          rows={4}
        />
      </FormSection>

      <FormSection as="h2" title={tc("entityIcon.label")}>
        <EntityIconPicker
          label={tc("entityIcon.label")}
          name={fields.name}
          value={icon}
          onChange={chooseIcon}
        />
      </FormSection>

      <FormSection as="h2" title={t("otherInfo")}>
        <ActionRow label={t("createdAt")}>
          <span>{new Date(classroom.createdAt).toLocaleString()}</span>
        </ActionRow>
        <ActionRow label={t("updatedAt")}>
          <span>{new Date(classroom.updatedAt).toLocaleString()}</span>
        </ActionRow>
      </FormSection>

      {canDeleteClassroom && (
        <FormSection as="h2" title={t("title", "教室管理")}>
          <ActionRow label={classroom.name}>
            <Button
              kind="secondary"
              data-testid="classroom-settings-open-delete"
              onClick={onOpenDeleteConfirm}
            >
              {archiveLabel ?? t("deleteClassroom", "刪除教室")}
            </Button>
          </ActionRow>
        </FormSection>
      )}
    </>
  );
};
