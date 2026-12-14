import type { ReactNode } from "react";
import { ConfirmDialog } from "@/shared/ui/kit";

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** A yes / no question for `useConfirmModal` callers, drawn by the kit `ConfirmDialog` so every confirmation looks alike. */
export const ConfirmModal = ({
  open,
  title,
  body,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) => (
  <ConfirmDialog
    open={open}
    testId="confirm-modal"
    title={title}
    body={body}
    confirmLabel={confirmLabel}
    cancelLabel={cancelLabel}
    danger={danger}
    onConfirm={onConfirm}
    onCancel={onCancel}
  />
);

export default ConfirmModal;
