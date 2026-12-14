import { ArrowRight, Edit } from "@carbon/icons-react";
import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/shared/contexts/ToastContext";
import { CreationCard } from "./CreationPreview";
import { EntityIconPicker, EntityMark } from "@/shared/ui/avatar";
import styles from "./CreateClassroomModal.module.scss";
import { Button, DialogAction, DialogCancel } from "@/shared/ui/kit";
import { CreationDrawer } from "./CreationDrawer";

interface CreateClassroomModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, description: string, icon?: string) => Promise<void>;
}

export const CreateClassroomModal: React.FC<CreateClassroomModalProps> = ({
  open,
  onClose,
  onSubmit,
}) => {
  const { t: tc } = useTranslation("common");
  const { t } = useTranslation("classroom");
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  const avatar = useRef<HTMLDivElement>(null);
  const iconLabel = t("creation.changeIcon", "更換教室圖示");
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setName("");
    setDescription("");
    setIcon(undefined);
    setChoosing(false);
  };

  const handleSubmit = async () => {
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(name.trim(), description.trim(), icon);
      reset();
    } catch (err) {
      showToast({
        kind: "error",
        title: t("creation.failed", "建立教室失敗"),
        subtitle: err instanceof Error ? err.message : t("creation.retry", "請稍後再試"),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  return (
    <CreationDrawer
      open={open}
      busy={submitting}
      onClose={handleClose}
      testId="create-classroom-modal"
      label={t("landing.create", "建立教室")}
      heading={t("creation.heading", "教室資訊設定")}
      actions={
        <>
          <DialogCancel disabled={submitting} onClick={handleClose}>{tc("button.cancel", "取消")}</DialogCancel>
          <DialogAction
            type="submit"
            form="create-classroom"
            data-testid="create-classroom-submit"
            disabled={submitting || !name.trim()}
            trailingIcon={<ArrowRight />}
          >
            {submitting ? t("creation.saving", "建立中…") : t("landing.create", "建立教室")}
          </DialogAction>
        </>
      }
    >
      <form
        id="create-classroom"
        inert={submitting}
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        <CreationCard
          leading={
            <div
              ref={avatar}
              className={styles.avatar}
              onBlur={(event) => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setChoosing(false);
              }}
              onKeyDown={(event) => {
                if (choosing && event.key === "Escape") {
                  setChoosing(false);
                  avatar.current?.querySelector("button")?.focus();
                }
              }}
            >
              <Button kind="ghost" type="button" className={styles.trigger} aria-label={iconLabel}
                title={iconLabel} aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
                <EntityMark name={name.trim() || t("name")} identity="classroom-preview" icon={icon} size="lg" teacher />
                <Edit className={styles.edit} aria-hidden="true" />
              </Button>
              {choosing && (
                <EntityIconPicker
                  teacher
                  label={iconLabel}
                  name={name}
                  identity="classroom-preview"
                  value={icon}
                  onChange={(key) => {
                    setIcon(key);
                    setChoosing(false);
                    avatar.current?.querySelector("button")?.focus();
                  }}
                />
              )}
            </div>
          }
          nameLabel={t("name", "教室名稱")}
          name={name}
          onNameChange={setName}
          description={description}
          onDescriptionChange={setDescription}
        />
      </form>
    </CreationDrawer>
  );
};
