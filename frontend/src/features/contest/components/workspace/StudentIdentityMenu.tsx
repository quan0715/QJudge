import { QrCode } from "@popcornt/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Settings } from "@carbon/icons-react";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useSettingsDialog } from "@/features/auth/contexts/SettingsDialogContext";
import { useAppShellDrawer, Switcher } from "@/shared/ui/kit";
import { Avatar } from "@/shared/ui/avatar";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { StudentQrDialog } from "./StudentQrDialog";
import styles from "./StudentExamSidebar.module.scss";

/** The student at the foot of the sidebar; the menu holds the attendance QR and settings. */
export function StudentIdentityMenu({
  contest,
  compact = false,
  side = "right",
}: {
  contest: ContestDetail;
  compact?: boolean;
  /** Where the compact menu opens: beside the folded sidebar, or below a page's top bar. */
  side?: "right" | "bottom";
}) {
  const drawer = useAppShellDrawer();
  const { user } = useAuth();
  const { open: openSettings } = useSettingsDialog();
  const { t } = useTranslation("contest");
  const [qr, setQr] = useState(false);
  if (!user) return null;
  const name = user.profile?.display_name || user.username;
  const qrLabel = t("studentWorkspace.qr", "我的 QR");
  const avatar = <Avatar name={name} identity={user.id} url={user.profile?.avatar_url ?? undefined} size="sm" />;
  const items = [
    ...(contest.attendanceCheckEnabled ? [{ id: "qr", label: qrLabel, leading: <QrCode size={16} /> }] : []),
    { id: "settings", label: t("studentWorkspace.settings", "設定"), leading: <Settings size={16} /> },
  ];
  const select = (id: string) => {
    if (drawer.open) drawer.close();
    if (id === "qr") setQr(true);
    else openSettings();
  };
  return (
    <>
      {compact ? (
        <Switcher icon={avatar} label={name} className={styles.accountIcon} side={side} align="end" items={items} onSelect={select} />
      ) : (
        <Switcher
          leading={avatar}
          label={name}
          description={name !== user.username ? user.username : undefined}
          className={styles.account}
          side="top"
          items={items}
          onSelect={select}
        />
      )}
      <StudentQrDialog contest={contest} open={qr} onClose={() => setQr(false)} />
    </>
  );
}
