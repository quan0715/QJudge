import { useRef, type ReactNode } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { Close } from "@carbon/icons-react";
import styles from "./Dialog.module.scss";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Names the close button in the header. */
  closeLabel: string;
  /** A short line above the title, such as a step count. */
  eyebrow?: string;
  /** sm 420px · md 560px · lg 760px. */
  size?: "sm" | "md" | "lg";
  /** Actions, end-aligned below the scrolling body. */
  footer?: ReactNode;
  testId?: string;
  children: ReactNode;
};

/**
 * A modal dialog with a title, a scrolling body and a footer of actions, on Radix so focus trapping,
 * Escape and outside clicks behave. For a yes / no question use `ConfirmDialog`.
 */
export function Dialog({
  open, onClose, title, closeLabel, eyebrow, size = "md", footer, testId, children,
}: DialogProps) {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={styles.overlay} />
        <RadixDialog.Content
          className={styles.dialog}
          data-size={size}
          data-testid={testId}
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current?.isConnected) opener.current.focus();
          }}
        >
          <div className={styles.header}>
            <div className={styles.heading}>
              {eyebrow && <span className={styles.eyebrow}>{eyebrow}</span>}
              <RadixDialog.Title className={styles.title}>{title}</RadixDialog.Title>
            </div>
            <RadixDialog.Close asChild>
              <button type="button" className={styles.close} aria-label={closeLabel} title={closeLabel}>
                <Close size={16} aria-hidden="true" />
              </button>
            </RadixDialog.Close>
          </div>
          <div className={styles.body}>{children}</div>
          {footer && <div className={styles.footer}>{footer}</div>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
