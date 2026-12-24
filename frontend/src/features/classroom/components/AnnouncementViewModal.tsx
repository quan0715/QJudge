import { useState } from "react";
import { Pin } from "@/shared/ui/kit/TeacherIcons";
import { useTranslation } from "react-i18next";
import type { ClassroomAnnouncement } from "@/core/entities/classroom.entity";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import {
  CalendarIcon,
  ConfirmDialog,
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogClose,
  DialogFooter,
  DialogTitle,
  Tag,
} from "@/shared/ui/kit";
import styles from "./AnnouncementViewModal.module.scss";

interface AnnouncementViewModalProps {
  announcement: ClassroomAnnouncement | null;
  canEdit: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export const AnnouncementViewModal: React.FC<AnnouncementViewModalProps> = ({
  announcement,
  canEdit,
  onClose,
  onEdit,
  onDelete,
}) => {
  const { t } = useTranslation("classroom");
  const { t: tc } = useTranslation("common");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  if (!announcement) return null;
  return (
    <>
      <Dialog open={!confirmDeleteOpen} onClose={onClose} size="lg">
        <DialogBar>
          <DialogClose label={tc("button.close")} />
        </DialogBar>
        <DialogBody>
        <DialogTitle display>{announcement.title}</DialogTitle>
        <div className={styles.meta}>
          {announcement.isPinned && (
            <Tag icon={<Pin size={12} aria-hidden="true" />}>{t("announcement.modal.form.pinned")}</Tag>
          )}
          {announcement.createdByUsername && <span>{announcement.createdByUsername}</span>}
          <span className={styles.date}>
            <CalendarIcon size={12} aria-hidden="true" />
            {new Date(announcement.createdAt).toLocaleDateString()}
          </span>
        </div>
        <div className={styles.body}>
          <MarkdownRenderer>{announcement.content}</MarkdownRenderer>
        </div>
        </DialogBody>
        {canEdit && (
          <DialogFooter>
            <DialogCancel onClick={() => setConfirmDeleteOpen(true)}>{tc("button.delete")}</DialogCancel>
            <DialogAction onClick={onEdit}>{tc("button.edit")}</DialogAction>
          </DialogFooter>
        )}
      </Dialog>

      <ConfirmDialog
        open={confirmDeleteOpen}
        danger
        title={t("confirmDeleteAnnouncementTitle")}
        body={
          <>
            <p>{t("confirmDeleteAnnouncementBody")}</p>
            <p><strong>{announcement.title}</strong></p>
          </>
        }
        confirmLabel={tc("button.delete")}
        cancelLabel={tc("button.cancel")}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          onDelete();
        }}
      />
    </>
  );
};
