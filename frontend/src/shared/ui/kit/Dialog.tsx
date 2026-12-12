import { createContext, useContext, useRef, type ButtonHTMLAttributes, type ComponentPropsWithRef, type ReactNode } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { Close } from "@carbon/icons-react";
import { ToolbarSegment, ToolbarSpacer } from "./FlushToolbar";
import { PanelBar, PanelBarMeta, PanelBarTitle } from "./PanelBar";
import styles from "./Dialog.module.scss";

const cx = (...names: Array<string | false | undefined>) => names.filter(Boolean).join(" ");

const DialogCloseContext = createContext<() => void>(() => {});

type DialogProps = {
  open: boolean;
  onClose: () => void;
  /** sm 420px · md 560px · lg 760px; `--qj-dialog-width` overrides any of them. */
  size?: "sm" | "md" | "lg";
  testId?: string;
  className?: string;
  /** The id of the element that describes the dialog, such as a confirmation's question. */
  describedBy?: string;
  preventCloseOnClickOutside?: boolean;
  children: ReactNode;
};

/**
 * A modal dialog shell on Radix (focus trap, Escape, outside click). It has no layout of its own: compose it from
 * `DialogBar`, `DialogBody` and `DialogFooter`, each optional. Exactly one `DialogTitle` names it — in the bar, or
 * as a `display` title in the body. For a yes / no question use `ConfirmDialog`.
 */
export function Dialog({ open, onClose, size = "md", testId, className, describedBy, preventCloseOnClickOutside, children }: DialogProps) {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={styles.overlay} />
        <RadixDialog.Content
          className={cx(styles.dialog, className)}
          data-size={size}
          data-testid={testId}
          aria-describedby={describedBy}
          onInteractOutside={preventCloseOnClickOutside ? event => event.preventDefault() : undefined}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current?.isConnected) opener.current.focus();
          }}
        >
          <DialogCloseContext.Provider value={onClose}>{children}</DialogCloseContext.Provider>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/** The dialog's top bar: a `PanelBar` for a `DialogTitle`, `DialogMeta` and `DialogClose`. */
export function DialogBar(props: ComponentPropsWithRef<"header">) {
  return <PanelBar {...props} />;
}

/** The dialog's accessible name. In the bar it sits at the bar's title size; `display` makes it the large body title. */
export function DialogTitle({ display, className, ...props }: ComponentPropsWithRef<"h2"> & { display?: boolean }) {
  return (
    <RadixDialog.Title asChild>
      {display
        ? <h2 {...props} className={cx(styles.displayTitle, className)} />
        : <PanelBarTitle {...props} className={className} />}
    </RadixDialog.Title>
  );
}

/** Quiet text in the bar, such as a step count. */
export function DialogMeta(props: ComponentPropsWithRef<"span">) {
  return <PanelBarMeta {...props} />;
}

/** The square close button at the bar's far edge; `label` names it. */
export function DialogClose({ label }: { label: string }) {
  const onClose = useContext(DialogCloseContext);
  return (
    <>
      <ToolbarSpacer />
      <ToolbarSegment square aria-label={label} title={label} className={styles.close} onClick={onClose}>
        <Close size={16} aria-hidden="true" />
      </ToolbarSegment>
    </>
  );
}

/** The scrolling content area. */
export function DialogBody({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div {...props} className={cx(styles.body, className)} />;
}

/** The action row under the body: cancel at the start, then an optional summary, then actions flush to the end. */
export function DialogFooter({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div {...props} className={cx(styles.footer, className)} />;
}

/** A quiet text-link button, usually "cancel". */
export function DialogCancel({ className, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} type={type} className={cx(styles.cancel, className)} />;
}

/** One live line about what the action will do; numbers inside can use `Numeral` or `<b>`. */
export function DialogSummary({ className, ...props }: ComponentPropsWithRef<"span">) {
  return <span {...props} className={cx(styles.summary, className)} />;
}

type DialogActionProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: "primary" | "danger";
  /** An icon after the label, such as an arrow; it nudges forward on hover. */
  trailingIcon?: ReactNode;
};

/** An action block as tall as the footer, flush to its end edge. */
export function DialogAction({ kind = "primary", trailingIcon, className, type = "button", children, ...props }: DialogActionProps) {
  return (
    <button {...props} type={type} data-kind={kind} className={cx(styles.action, className)}>
      {children}
      {trailingIcon && <span aria-hidden="true" className={styles.trailing}>{trailingIcon}</span>}
    </button>
  );
}
