import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/kit";
import ContestClarifications from "../../../components/ContestClarifications";
import type { AdminPanelProps } from "../../../modules/types";
import AdminParticipantsPanel from "../../admin/panels/AdminParticipantsPanel";
import ContestLogsScreen from "../../settings/ContestLogsScreen";
import { ExamHeaderActions, useRequestExamStep } from "../ExamWorkspaceSlots";
import styles from "./ProctorStep.module.scss";

export default function ProctorStep(props: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const [params] = useSearchParams();
  const section = useRef<HTMLElement>(null);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const requestStep = useRequestExamStep();
  const showClarifications = params.get("tab") === "clarifications";
  useEffect(() => {
    if (showClarifications) section.current?.scrollIntoView?.();
  }, [showClarifications]);
  if (!props.contest) return null;
  return <div className={styles.sections}>
    {props.contest.permissions?.canManageClarifications && <ExamHeaderActions>
      <Button onClick={() => setAnnouncementOpen(true)}>{t("announcements.post")}</Button>
    </ExamHeaderActions>}
    <section>
      <AdminParticipantsPanel {...props} workspace onOpenGrades={() => requestStep(props.contest?.contestType === "coding" ? "results" : "grade")} />
    </section>
    <section>
      <ContestLogsScreen embedded />
    </section>
    <section ref={section}>
      <ContestClarifications contestId={props.contestId} mode="manage" problems={props.contest.problems}
        contestStatus={props.contest.status} contestEndTime={props.contest.endTime} embedded compact
        announcementOpen={announcementOpen} onAnnouncementOpenChange={setAnnouncementOpen} />
    </section>
  </div>;
}
