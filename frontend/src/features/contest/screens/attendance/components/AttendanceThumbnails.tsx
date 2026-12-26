import { useTranslation } from "react-i18next";
import type { AttendancePhotoRequirement } from "../lib/photoRequirements";
import styles from "./StepContent.module.scss";

export type AttendancePhotos = {
  requirements: AttendancePhotoRequirement[];
  photoUrls: Partial<Record<AttendancePhotoRequirement["id"], string>>;
};

export function AttendanceThumbnails({ requirements, photoUrls, label }: AttendancePhotos & { label: string }) {
  const { t } = useTranslation("contest");
  return (
    <section className={styles.thumbnails} aria-label={label}>
      {requirements.map((requirement) => {
        const url = photoUrls[requirement.id];
        return url ? (
          <figure key={requirement.id}>
            <img
              src={url}
              alt={t("attendance.confirm.photoPreviewAlt", "{{label}}預覽", {
                label: requirement.label,
              })}
            />
            <figcaption>{requirement.label}</figcaption>
          </figure>
        ) : null;
      })}
    </section>
  );
}
