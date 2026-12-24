import { useEffect, useState } from "react";
import { Button } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import type { ConnectedApp } from "@/core/entities/auth.entity";
import {
  disconnectApp,
  getConnectedApps,
} from "@/infrastructure/api/repositories/user.repository";
import { useToast } from "@/shared/contexts";
import { ActionRow, FormSection, Notice } from "@/shared/ui/kit";

/** Applications the user authorized through OAuth. Hidden while there are none. */
export function ConnectedApps() {
  const { t, i18n } = useTranslation();
  const { showToast } = useToast();
  const [apps, setApps] = useState<ConnectedApp[]>([]);
  const [failed, setFailed] = useState(false);
  const [disconnecting, setDisconnecting] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    getConnectedApps()
      .then((loaded) => active && setApps(loaded))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const disconnect = async (app: ConnectedApp) => {
    setDisconnecting(app.id);
    try {
      await disconnectApp(app.id);
      setApps((current) => current.filter(({ id }) => id !== app.id));
      showToast({ kind: "success", title: t("profile.appDisconnected", { name: app.name }) });
    } catch {
      showToast({ kind: "error", title: t("profile.appDisconnectFailed", { name: app.name }) });
    } finally {
      setDisconnecting(null);
    }
  };

  if (!failed && apps.length === 0) return null;

  return (
    <FormSection title={t("profile.connectedApps")}>
      {failed && <Notice tone="danger" title={t("profile.connectedAppsFailed")} />}
      {apps.map((app) => (
        <ActionRow
          key={app.id}
          label={app.name}
          description={[
            ...app.hosts,
            `${t("profile.lastActive")} ${new Date(app.lastActiveAt).toLocaleDateString(i18n.language)}`,
          ].join(" · ")}
        >
          <Button
            kind="secondary"
            size="sm"
            aria-label={t("profile.disconnectApp", { name: app.name })}
            disabled={disconnecting !== null}
            onClick={() => disconnect(app)}
          >
            {t("profile.disconnect")}
          </Button>
        </ActionRow>
      ))}
    </FormSection>
  );
}
