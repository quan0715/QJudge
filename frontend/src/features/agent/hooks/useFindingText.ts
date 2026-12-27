import { useTranslation } from "react-i18next";
import type { OpenFinding } from "../domain/findings";

/** What a finding says. The program's own checks read as they do in the exam editor. */
export function useFindingText(): (finding: OpenFinding) => string {
  const { t } = useTranslation("contest");
  return (finding) =>
    finding.source === "agent" ? finding.message : t(`workbench.edit.${finding.checkKind}`);
}
