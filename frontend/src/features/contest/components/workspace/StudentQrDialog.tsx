import { QRCodeSVG } from "@rc-component/qrcode";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { Dialog, DialogBar, DialogBody, DialogClose, DialogTitle } from "@/shared/ui/kit";
import { buildStudentLocatorQrValue } from "../../attendance/attendanceQr";
import type { ContestDetail } from "@/core/entities/contest.entity";
import styles from "./StudentExamSidebar.module.scss";

/** The student's own attendance QR, which a proctor scans at check-in and check-out. */
export function StudentQrDialog({ contest, open, onClose }: { contest: ContestDetail; open: boolean; onClose: () => void }) {
  const { t } = useTranslation("contest");
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Dialog open={open} onClose={onClose}>
      <DialogBar>
        <DialogTitle>{t("studentWorkspace.qr", "我的 QR")}</DialogTitle>
        <DialogClose label={t("common:button.close")} />
      </DialogBar>
      <DialogBody>
        <div className={styles.qr}>
          <QRCodeSVG value={buildStudentLocatorQrValue(contest.id, user.id)} size={220} />
        </div>
      </DialogBody>
    </Dialog>
  );
}
