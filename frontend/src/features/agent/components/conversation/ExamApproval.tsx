import { useTranslation } from "react-i18next";
import type { CopilotApprovalCardProps } from "@copilot";
import { HITLCard } from "@/features/chatbot/components/chat-ui/HITLCard";
import { Button } from "@/shared/ui/kit";
import { useWorkbench } from "../workspace/WorkbenchContext";
import styles from "./Conversation.module.scss";

const fields: Record<string, string> = {
  name: "examWorkspace.publish.name",
  description: "examWorkspace.publish.description",
  rules: "examWorkspace.publish.rules",
  start_time: "examWorkspace.publish.startAt",
  end_time: "examWorkspace.publish.endAt",
  attendance_check_enabled: "patrol.setting",
  attendance_photo_policy: "settings.attendancePhotoPolicy.label",
  cheat_detection_enabled: "examWorkspace.prepare.antiCheat",
  webcam_required: "settings.anticheat.requireWebcam",
  allow_multiple_joins: "settings.allowMultipleJoins",
  scoreboard_visible_during_contest: "examWorkspace.publish.scoreboard",
};

/** Show every proposed setting. Mixed operations and unfamiliar fields keep the general review. */
export function ExamApproval(props: CopilotApprovalCardProps) {
  const { request, pending, onSubmit } = props;
  const { t, i18n } = useTranslation("agent");
  const { t: tc } = useTranslation("contest");
  const bench = useWorkbench();
  const [call] = request.actions;
  const args = call?.arguments;
  const create = args?.action === "create";
  const targetKey = create ? "classroom_id" : "contest_id";
  const id = args?.[targetKey];
  const entries = Object.entries(args ?? {}).filter(([key, value]) =>
    value != null && key !== "action" && key !== targetKey && key !== "contest_type");
  if (request.actions.length !== 1 || call.name !== "qjudge_contest_manager" ||
      (!create && args?.action !== "update") || typeof id !== "string" ||
      (create ? !["paper_exam", "coding"].includes(String(args?.contest_type)) : args?.contest_type != null) ||
      entries.some(([key, value]) => !Object.hasOwn(fields, key) || !["string", "boolean"].includes(typeof value))) {
    return <HITLCard {...props} />;
  }
  const route = bench?.route;
  const current = route?.kind === "exam" && (create ? !route.contestId && route.classroomId === id : route.contestId === id);
  const display = (key: string, value: unknown) => {
    if (typeof value === "boolean") return t(value ? "common:status.enabled" : "common:status.disabled");
    if (key === "attendance_photo_policy" && (value === "room" || value === "room_and_selfie")) {
      return tc(value === "room" ? "settings.attendancePhotoPolicy.room" : "settings.attendancePhotoPolicy.roomAndSelfie");
    }
    if (key.endsWith("_time") && typeof value === "string" && Number.isFinite(Date.parse(value))) {
      return new Date(value).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "long" });
    }
    return String(value) || "—";
  };
  return (
    <section className={styles.examApproval}>
      <h2>{t(create ? "bench.create" : "bench.settings")}{create && " · " + tc("examWorkspace.types." + args?.contest_type) + " · " + t("bench.draft")}</h2>
      <dl>
        <div>
          <dt>{t(create ? "bench.room" : "workspace.name")}</dt>
          <dd>{current && bench?.label ? bench.label : id}</dd>
        </div>
        {entries.map(([key, value]) => (
          <div key={key}><dt>{tc(fields[key])}</dt><dd>{display(key, value)}</dd></div>
        ))}
      </dl>
      <footer>
        {request.allowedDecisions.includes("reject") && <Button disabled={pending} onClick={() => onSubmit("reject")}>{t("cancel")}</Button>}
        {request.allowedDecisions.includes("approve") && <Button kind="primary" disabled={pending}
          onClick={() => onSubmit("approve")}>{create ? t("bench.create") : t("chatbot:ui.confirmAction")}</Button>}
      </footer>
    </section>
  );
}
