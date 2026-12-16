import React from "react";
import { useTranslation } from "react-i18next";
import { Renew } from "@carbon/icons-react";
import { useToast } from "@/shared/contexts/ToastContext";
import { Button, CopyButton, StatusIndicator } from "@/shared/ui/kit";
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

  const actionToken = `qj_cj_${code.trim().toUpperCase()}`;
  const inviteLink = `${window.location.origin}/invite/${encodeURIComponent(actionToken)}`;

  return (
    <div className={styles.root}>
      <div className={styles.row}>
        <code className={styles.url}>{inviteLink}</code>
        {!enabled && (
          <StatusIndicator tone="danger">{t("inviteLink.disabled", "已停用")}</StatusIndicator>
        )}
        <CopyButton
          value={inviteLink}
          label={t("inviteLink.copy", "複製連結")}
          copiedLabel={t("inviteLink.copied", "已複製")}
          onError={error => showToast({
            kind: "error",
            title: t("inviteLink.copyFailed", "複製邀請連結失敗"),
            subtitle: error instanceof Error ? error.message : undefined,
          })}
        />
      </div>
      {onRegenerate && <Button kind="ghost" size="sm" className={styles.regenerate} onClick={onRegenerate}>
        <Renew size={16} aria-hidden="true" />
        {t("inviteLink.regenerate", "重新產生連結")}
      </Button>}
    </div>
  );
};
