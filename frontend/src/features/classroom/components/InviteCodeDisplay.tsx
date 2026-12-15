import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Checkmark, Copy, Renew } from "@carbon/icons-react";
import { useToast } from "@/shared/contexts/ToastContext";
import { Button, StatusIndicator } from "@/shared/ui/kit";
import styles from "./InviteCodeDisplay.module.scss";

interface InviteCodeDisplayProps {
  code: string;
  enabled: boolean;
  onRegenerate?: () => void;
}

export const InviteCodeDisplay: React.FC<InviteCodeDisplayProps> = ({
  code,
  enabled,
  onRegenerate,
}) => {
  const { t } = useTranslation("classroom");
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const actionToken = `qj_cj_${code.trim().toUpperCase()}`;
  const inviteLink = `${window.location.origin}/invite/${encodeURIComponent(actionToken)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      showToast({
        kind: "error",
        title: t("inviteLink.copyFailed", "複製邀請連結失敗"),
        subtitle: error instanceof Error ? error.message : undefined,
      });
    }
  };

  const copyLabel = copied ? t("inviteLink.copied", "已複製") : t("inviteLink.copy", "複製連結");

  return (
    <div className={styles.root}>
      <div className={styles.row}>
        <code className={styles.url}>{inviteLink}</code>
        {!enabled && (
          <StatusIndicator tone="danger">{t("inviteLink.disabled", "已停用")}</StatusIndicator>
        )}
        <Button kind="ghost" size="sm" aria-label={copyLabel} title={copyLabel} onClick={() => void handleCopy()}>
          {copied ? <Checkmark size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        </Button>
      </div>
      {onRegenerate && <Button kind="ghost" size="sm" className={styles.regenerate} onClick={onRegenerate}>
        <Renew size={16} aria-hidden="true" />
        {t("inviteLink.regenerate", "重新產生連結")}
      </Button>}
    </div>
  );
};
