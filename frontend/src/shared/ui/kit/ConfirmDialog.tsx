import { useId, type ReactNode } from "react";
import { Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogFooter, DialogTitle } from "./Dialog";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
  testId?: string;
  confirmTestId?: string;
};

/** A yes / no question in the shared dialog shell: the title in the bar, the question in the body, cancel and the action in the footer. */
export function ConfirmDialog({
  open, title, body, confirmLabel, cancelLabel, onConfirm, onCancel, danger, testId, confirmTestId,
}: ConfirmDialogProps) {
  const bodyId = useId();
  return (
    <Dialog open={open} onClose={onCancel} size="sm" testId={testId} describedBy={bodyId}>
      <DialogBar>
        <DialogTitle>{title}</DialogTitle>
      </DialogBar>
      <DialogBody id={bodyId}>{body}</DialogBody>
      <DialogFooter>
        <DialogCancel onClick={onCancel}>{cancelLabel}</DialogCancel>
        <DialogAction kind={danger ? "danger" : "primary"} data-testid={confirmTestId} onClick={onConfirm}>{confirmLabel}</DialogAction>
      </DialogFooter>
    </Dialog>
  );
}
