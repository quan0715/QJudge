import {
  ArrowLeft, Button, EmptyDocumentIllustration, Grid, LockedIllustration,
  MaintenanceIllustration, NotFoundIllustration, OfflineIllustration, Renew, WaitingIllustration,
} from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/shared/ui/kit";
import styles from "./ErrorPage.module.scss";

type Props = {
  theme?: "white" | "g10" | "g90" | "g100";
  code?: number;
  title?: string;
  description?: string;
  onRetry?: () => void;
  onBack?: () => void;
  onHome?: () => void;
  homeLabel?: string;
  backLabel?: string;
};

function recovery(code?: number) {
  if (code == null) return ["crash", MaintenanceIllustration] as const;
  if (code === 404 || code === 410) return ["missing", NotFoundIllustration] as const;
  if (code === 401 || code === 403) return ["access", LockedIllustration] as const;
  if (code === 0 || code === 408) return ["connection", OfflineIllustration] as const;
  if (code === 429 || code === 504) return ["wait", WaitingIllustration] as const;
  if (code >= 400 && code < 500) return ["input", EmptyDocumentIllustration] as const;
  return ["service", MaintenanceIllustration] as const;
}

export function ErrorPage({ theme, code, title, description, onRetry, onBack, onHome,
  backLabel, homeLabel }: Props) {
  const { t } = useTranslation("common");
  const [category, Art] = recovery(code);
  const mode = theme && (theme === "g100" || theme === "g90" ? "dark" : "light");
  return (
    <main className={styles.page} data-pt-root="" data-product="edu" data-theme={mode}>
      <EmptyState
        icon={<Art size="lg" animated />}
        title={
          <span role="heading" aria-level={1} className={styles.heading}>
            {!!code && <span className={styles.code}>{code}</span>}
            <span>{title || t(`recovery.${category}`)}</span>
          </span>
        }
        description={description}
        action={<div className={styles.actions}>
          {onRetry && <Button size="lg" kind="primary" icon={<Renew />} onClick={onRetry}>{t("recovery.retry")}</Button>}
          {onHome && <Button size="lg" kind={onRetry ? "ghost" : "primary"} icon={<Grid />} onClick={onHome}>
            {homeLabel || t("recovery.home")}
          </Button>}
          {onBack && <Button size="lg" kind="ghost" icon={<ArrowLeft />} onClick={onBack}>
            {backLabel || t("recovery.back")}
          </Button>}
        </div>}
      />
    </main>
  );
}
