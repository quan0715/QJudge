import React, { useId, useRef, useState } from "react";
import { Button, Dialog, DialogBar, DialogBody, DialogClose, DialogTitle, Tabs } from "@popcornt/ui";
import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";
import { useTranslation } from "react-i18next";
import "./SettingsModal.scss";

export interface SettingsModalNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
  hidden?: boolean;
}

export interface SettingsModalProps {
  open: boolean;
  onRequestClose: () => void;
  modalHeading: string;
  navItems: SettingsModalNavItem[];
  initialActiveId?: string;
  renderPanel: (activeId: string) => React.ReactNode;
  className?: string;
}

function SettingsModalContent({
  onRequestClose, modalHeading, navItems, initialActiveId, renderPanel, className,
}: Omit<SettingsModalProps, "open">) {
  const { t } = useTranslation("common");
  const visible = navItems.filter(item => !item.hidden);
  const [selected, select] = useState(initialActiveId);
  const active = visible.find(item => item.id === selected) ?? visible[0];
  const body = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const hasNav = visible.length > 1;

  function switchTo(id: string) {
    if (id === active?.id) return;
    select(id);
    if (body.current) body.current.scrollTop = 0;
  }

  return (
    <Dialog
      open
      size="lg"
      onClose={onRequestClose}
      preventCloseOnClickOutside
      className={["settings-modal", !hasNav && "settings-modal--single", className].filter(Boolean).join(" ")}
    >
      <DialogBar>
        <DialogTitle>{modalHeading}</DialogTitle>
        <DialogClose label={t("button.close", "關閉")} />
      </DialogBar>
      <div className="settings-modal__layout">
        {hasNav && (
          <>
            <nav className="settings-modal__nav" aria-label={modalHeading}>
              {visible.map(({ id, icon: Icon, label }) => (
                <Button
                  key={id}
                  type="button"
                  kind="ghost"
                  icon={<Icon size={18} />}
                  iconPosition="start"
                  aria-current={id === active.id ? "page" : undefined}
                  aria-controls={panelId}
                  onClick={() => switchTo(id)}
                >
                  {label}
                </Button>
              ))}
            </nav>
            <div className="settings-modal__mobile">
              <Tabs
                label={modalHeading}
                variant="underline"
                tabs={visible.map(({ id, label }) => ({ key: id, label }))}
                current={active.id}
                onSelect={switchTo}
              />
            </div>
          </>
        )}
        <DialogBody
          ref={body}
          id={panelId}
          role="region"
          aria-label={active?.label}
          className="settings-modal__content"
          tabIndex={0}
        >
          {active && renderPanel(active.id)}
        </DialogBody>
      </div>
    </Dialog>
  );
}

export function SettingsModal({ open, ...props }: SettingsModalProps) {
  return open ? <SettingsModalContent {...props} /> : null;
}

export default SettingsModal;
