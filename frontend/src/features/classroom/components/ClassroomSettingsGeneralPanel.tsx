import React from "react";
import { useTranslation } from "react-i18next";
import { isClassroomOwnerRole, type ClassroomDetail } from "@/core/entities/classroom.entity";
import { useGeneralSettingsDraft } from "@/shared/hooks/useGeneralSettingsDraft";
import { useEntityIconSetting } from "@/shared/hooks/useEntityIconSetting";
import { useToast } from "@/shared/contexts/ToastContext";
import { Section, FieldRow, ActionRow } from "@/shared/layout/SettingsPanel";
import { EntityIconPicker } from "@/shared/ui/avatar";
import { Button, TextArea, TextInput } from "@/shared/ui/kit";
import { updateClassroom } from "@/infrastructure/api/repositories/classroom.repository";
import styles from "./ClassroomSettingsGeneralPanel.module.scss";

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
  const canDeleteClassroom = isClassroomOwnerRole(classroom.currentUserRole);

  const { fields, changeField } = useGeneralSettingsDraft(
    classroom,
    async (values) => {
      await updateClassroom(classroom.id, values);
      await onRefresh();
    },
    (error) => showToast({ kind: "error", title: t("settingsSaveFailed"), subtitle: error.message }),
  );
  const { icon, choose: chooseIcon } = useEntityIconSetting(
    classroom.id,
    classroom.icon ?? "",
    async (next) => {
      await updateClassroom(classroom.id, { icon: next });
      await onRefresh();
    },
    (error) => showToast({ kind: "error", title: t("settingsSaveFailed"), subtitle: error.message }),
  );

  return (
    <>
      <Section title={t("basicInfo")}>
        <FieldRow label={t("name")}>
          <TextInput
            id="classroom-settings-name"
            data-testid="classroom-settings-name"
            hideLabel
            label={t("name")}
            value={fields.name}
            onChange={(event) => changeField("name", event.target.value)}
          />
        </FieldRow>
        <FieldRow label={t("description")}>
          <TextArea
            id="classroom-settings-description"
            data-testid="classroom-settings-description"
            hideLabel
            label={t("description")}
            value={fields.description}
            onChange={(event) => changeField("description", event.target.value)}
            rows={4}
          />
        </FieldRow>
        <FieldRow label={tc("entityIcon.label")}>
          <EntityIconPicker
            label={tc("entityIcon.label")}
            name={fields.name}
            identity={classroom.id}
            value={icon}
            onChange={chooseIcon}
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
        <Section title={archiveLabel ?? t("deleteClassroom", "刪除教室")}>
          <div className={styles.dangerRow}>
            <Button
              kind="secondary"
              data-testid="classroom-settings-open-delete"
              onClick={onOpenDeleteConfirm}
            >
              {archiveLabel ?? t("deleteClassroom", "刪除教室")}
            </Button>
          </div>
        </Section>
      )}
    </>
  );
};
