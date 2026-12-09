import { useRef, type ReactNode } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { Close } from "@carbon/icons-react";
import { ToolbarSegment, ToolbarSpacer } from "./FlushToolbar";
import { PanelBar, PanelBarMeta, PanelBarTitle } from "./PanelBar";
import styles from "./Dialog.module.scss";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Names the close button in the header. */
  closeLabel: string;
  /** Quiet text after the title in the bar, such as a step count. */
  meta?: string;
  /** sm 420px · md 560px · lg 760px. */
  size?: "sm" | "md" | "lg";
  /** Actions, end-aligned below the scrolling body. */
  footer?: ReactNode;
  testId?: string;
  children: ReactNode;
};

/**
 * A modal dialog with a `PanelBar` title, a scrolling body and a footer of actions, on Radix so focus trapping,
 * Escape and outside clicks behave. For a yes / no question use `ConfirmDialog`.
 */
export function Dialog({
  open, onClose, title, closeLabel, meta, size = "md", footer, testId, children,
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
          <PanelBar>
            <RadixDialog.Title asChild><PanelBarTitle>{title}</PanelBarTitle></RadixDialog.Title>
            {meta && <PanelBarMeta>{meta}</PanelBarMeta>}
            <ToolbarSpacer />
            <ToolbarSegment square aria-label={closeLabel} title={closeLabel} onClick={onClose}>
              <Close size={16} aria-hidden="true" />
            </ToolbarSegment>
          </PanelBar>
          <div className={styles.body}>{children}</div>
          {footer && <div className={styles.footer}>{footer}</div>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
