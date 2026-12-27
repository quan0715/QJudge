import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Dialog, DialogAction, DialogBar, DialogBody, DialogCancel,
  DialogClose, DialogFooter, DialogTitle,
} from "@/shared/ui/kit";

interface BankFormDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: () => void;
  title: string;
  confirmLabel: string;
  disabled: boolean;
  pending: boolean;
  size?: "sm" | "md";
  testId?: string;
  children: ReactNode;
}

export function BankFormDialog({
  open, onClose, onSubmit, title, confirmLabel, disabled, pending, size = "sm", testId, children,
}: BankFormDialogProps) {
  const { t } = useTranslation("common");
  const id = useId();
  return (
    <Dialog open={open} onClose={() => { if (!pending) onClose(); }} size={size} testId={testId}>
      <DialogBar>
        <DialogTitle>{title}</DialogTitle>
        <DialogClose label={t("button.close", "關閉")} disabled={pending} />
      </DialogBar>
      <DialogBody>
        <form
          id={id}
          style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "var(--qj-space-4)" }}
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!pending && !disabled) onSubmit();
          }}
        >
          {children}
        </form>
      </DialogBody>
      <DialogFooter>
        <DialogCancel disabled={pending}>{t("button.cancel", "取消")}</DialogCancel>
        <DialogAction type="submit" form={id} loading={pending} disabled={disabled}>{confirmLabel}</DialogAction>
      </DialogFooter>
    </Dialog>
  );
}
