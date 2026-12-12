import { useTranslation } from "react-i18next";
import { Dialog, DialogBar, DialogBody, DialogClose, DialogTitle, StatusIndicator } from "@/shared/ui/kit";
import styles from "../exam/ExamModals.module.scss";

export function ExamModeMonitorModal({ open, onRequestClose }: { open: boolean; onRequestClose: () => void }) {
  const { t } = useTranslation("contest");
  return (
    <Dialog open={open} onClose={onRequestClose} size="sm">
      <DialogBar>
        <DialogTitle>{t("monitor.title")}</DialogTitle>
        <DialogClose label={t("common:button.close", "關閉")} />
      </DialogBar>
      <DialogBody className={styles.content}>
        <StatusIndicator tone="warning">{t("monitor.antiCheatEnabled")}</StatusIndicator>
        <h3>{t("monitor.rulesTitle")}</h3>
        <p>{t("monitor.noExitFullscreen")}</p>
        <p className={styles.warning}>{t("monitor.warningMessage")}</p>
      </DialogBody>
    </Dialog>
  );
}
