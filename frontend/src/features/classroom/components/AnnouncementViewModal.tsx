import { useState } from "react";
import { Calendar, Pin } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { ClassroomAnnouncement } from "@/core/entities/classroom.entity";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { Button, ConfirmDialog, Dialog, Tag } from "@/shared/ui/kit";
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
      <Dialog
        open={!confirmDeleteOpen}
        onClose={onClose}
        size="lg"
        title={announcement.title}
        closeLabel={tc("button.close")}
        footer={
          canEdit ? (
            <>
              <Button kind="ghost" onClick={() => setConfirmDeleteOpen(true)}>{tc("button.delete")}</Button>
              <Button kind="primary" onClick={onEdit}>{tc("button.edit")}</Button>
            </>
          ) : undefined
        }
      >
        <div className={styles.meta}>
          {announcement.isPinned && (
            <Tag icon={<Pin size={12} aria-hidden="true" />}>{t("announcement.modal.form.pinned")}</Tag>
          )}
          {announcement.createdByUsername && <span>{announcement.createdByUsername}</span>}
          <span className={styles.date}>
            <Calendar size={12} aria-hidden="true" />
            {new Date(announcement.createdAt).toLocaleDateString()}
          </span>
        </div>
        <div className={styles.body}>
          <MarkdownRenderer>{announcement.content}</MarkdownRenderer>
        </div>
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
