import { Close } from "@carbon/icons-react";
import * as Dialog from "@radix-ui/react-dialog";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  DialogBar,
  DialogBody,
  DialogFooter,
  PanelBarTitle,
  ToolbarSegment,
  ToolbarSpacer,
} from "@/shared/ui/kit";
import styles from "./CreationDrawer.module.scss";

interface CreationDrawerProps {
  open: boolean;
  onClose: () => void;
  busy: boolean;
  testId: string;
  label: string;
  progress?: ReactNode;
  heading?: string;
  children: ReactNode;
  actions: ReactNode;
}

export function CreationDrawer({
  open, onClose, busy, testId, label, progress, heading, children, actions,
}: CreationDrawerProps) {
  const { t } = useTranslation("common");
  const opener = useRef<HTMLElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const closeLabel = t("button.close", "關閉");
  const previousHeading = useRef(heading);

  function focusStep() {
    if (body.current) body.current.scrollTop = 0;
    const target = body.current?.querySelector<HTMLElement>('form input[type="text"]')
      ?? body.current?.querySelector<HTMLElement>("h3");
    target?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (open && previousHeading.current !== heading) focusStep();
    previousHeading.current = heading;
  }, [open, heading]);

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.drawer}
          data-testid={testId}
          aria-describedby={undefined}
          aria-busy={busy}
          onEscapeKeyDown={(event) => {
            // The first Escape dismisses the open date or time picker.
            if (body.current?.querySelector('[aria-expanded="true"]')) event.preventDefault();
          }}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            focusStep();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current?.isConnected) opener.current.focus();
          }}
        >
          <DialogBar className={styles.bar}>
            <Dialog.Title asChild><PanelBarTitle>{label}</PanelBarTitle></Dialog.Title>
            <ToolbarSpacer />
            <ToolbarSegment square aria-label={closeLabel} title={closeLabel} disabled={busy} onClick={onClose}>
              <Close aria-hidden="true" />
            </ToolbarSegment>
          </DialogBar>
          <DialogBody ref={body} className={styles.body}>
            {progress}
            <div key={heading ?? "details"} className={styles.step}>
              {heading && <h3 tabIndex={-1} className={styles.title}>{heading}</h3>}
              {children}
            </div>
          </DialogBody>
          <DialogFooter className={styles.footer}>{actions}</DialogFooter>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
