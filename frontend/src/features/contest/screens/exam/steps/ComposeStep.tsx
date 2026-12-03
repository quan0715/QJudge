import { useTranslation } from "react-i18next";
import type { AdminPanelProps } from "../../../modules/types";

export default function ComposeStep(_props: AdminPanelProps) {
  const { t } = useTranslation("contest");
  return <h2>{t("examWorkspace.steps.compose")}</h2>;
}
