import { ArrowRight } from "@carbon/icons-react";
import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { MarkdownField } from "@/shared/ui/markdown/markdownEditor";
import { useToast } from "@/shared/contexts/ToastContext";
import {
  createAnnouncement,
  updateAnnouncement,
} from "@/infrastructure/api/repositories/classroom.repository";
import type { ClassroomAnnouncement } from "@/core/entities/classroom.entity";
import {
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogClose,
  DialogFooter,
  DialogTitle,
  Switch,
  TextInput,
} from "@/shared/ui/kit";
import styles from "./AnnouncementModal.module.scss";

interface AnnouncementModalProps {
  open: boolean;
  classroomId: string;
  /** Pass an existing announcement to edit; omit for create mode */
  announcement?: ClassroomAnnouncement | null;
  onClose: () => void;
  onSaved: () => void;
}

export const AnnouncementModal: React.FC<AnnouncementModalProps> = ({
  open,
  classroomId,
  announcement,
  onClose,
  onSaved,
}) => {
  const { t } = useTranslation("classroom");
  const { showToast } = useToast();
  const isEdit = !!announcement;

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && announcement) {
      setTitle(announcement.title);
      setContent(announcement.content);
      setIsPinned(announcement.isPinned);
    } else if (open) {
      setTitle("");
      setContent("");
      setIsPinned(false);
    }
  }, [open, announcement]);

  const handleSubmit = async () => {
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      if (isEdit) {
        await updateAnnouncement(classroomId, announcement!.id, {
          title: title.trim(),
          content,
          is_pinned: isPinned,
        });
      } else {
        await createAnnouncement(classroomId, {
          title: title.trim(),
          content,
          is_pinned: isPinned,
        });
      }
      onSaved();
    } catch (err) {
      showToast({
        kind: "error",
        title: isEdit
          ? t("announcement.updateFailed")
          : t("announcement.createFailed"),
        subtitle: err instanceof Error ? err.message : t("loadFailedHint", "請稍後再試"),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const submitLabel = submitting
    ? isEdit
      ? t("announcement.modal.submittingEdit")
      : t("announcement.modal.submittingCreate")
    : isEdit
    ? t("announcement.modal.submitEdit")
    : t("announcement.modal.submitCreate");

  return (
    <Dialog open={open} onClose={onClose} size="lg">
      <DialogBar>
        <DialogClose label={t("common:button.close")} />
      </DialogBar>
      <DialogBody>
      <DialogTitle display>{isEdit ? t("announcement.modal.titleEdit") : t("announcement.modal.titleCreate")}</DialogTitle>
      <div className={styles.form}>
        <TextInput
          id="announcement-title"
          label={t("announcement.modal.form.title")}
          placeholder={t("announcement.modal.form.titlePlaceholder")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        <div className={styles.pinRow}>
          <span id="announcement-pinned-label">{t("announcement.modal.form.pinned")}</span>
          <Switch
            id="announcement-pinned"
            labelledBy="announcement-pinned-label"
            checked={isPinned}
            onChange={setIsPinned}
          />
        </div>

        <MarkdownField
          id="announcement-content"
          labelText={t("announcement.modal.form.content")}
          value={content}
          onChange={setContent}
          placeholder={t("announcement.modal.form.contentPlaceholder")}
          minHeight="250px"
        />
      </div>
      </DialogBody>
      <DialogFooter>
        <DialogCancel onClick={onClose}>{t("common:button.cancel")}</DialogCancel>
        <DialogAction disabled={submitting || !title.trim()} trailingIcon={<ArrowRight />} onClick={() => void handleSubmit()}>
          {submitLabel}
        </DialogAction>
      </DialogFooter>
    </Dialog>
  );
};
