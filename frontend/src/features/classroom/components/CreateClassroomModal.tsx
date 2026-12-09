import { ArrowRight } from "@carbon/icons-react";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/shared/contexts/ToastContext";
import {
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogClose,
  DialogFooter,
  DialogTitle,
  TextArea,
  TextInput,
} from "@/shared/ui/kit";
import styles from "./CreateClassroomModal.module.scss";

interface CreateClassroomModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, description: string) => Promise<void>;
}

export const CreateClassroomModal: React.FC<CreateClassroomModalProps> = ({
  open,
  onClose,
  onSubmit,
}) => {
  const { t: tc } = useTranslation("common");
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(name.trim(), description.trim());
      setName("");
      setDescription("");
    } catch (err) {
      showToast({
        kind: "error",
        title: "建立教室失敗",
        subtitle: err instanceof Error ? err.message : "請稍後再試",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setName("");
    setDescription("");
    onClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} testId="create-classroom-modal">
      <DialogBar>
        <DialogClose label={tc("button.close", "關閉")} />
      </DialogBar>
      <DialogBody>
      <DialogTitle display>建立教室</DialogTitle>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        <TextInput
          id="classroom-name"
          data-testid="create-classroom-name"
          label="教室名稱"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例：資料結構 2026 秋"
        />
        <TextArea
          id="classroom-description"
          data-testid="create-classroom-description"
          label="描述（選填）"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          placeholder="課程簡介"
        />
      </form>
      </DialogBody>
      <DialogFooter>
        <DialogCancel onClick={handleClose}>{tc("button.cancel", "取消")}</DialogCancel>
        <DialogAction
          data-testid="create-classroom-submit"
          disabled={submitting || !name.trim()}
          trailingIcon={<ArrowRight />}
          onClick={() => void handleSubmit()}
        >
          {submitting ? "建立中..." : "建立"}
        </DialogAction>
      </DialogFooter>
    </Dialog>
  );
};
