import { useTranslation } from "react-i18next";
import type { BoundContest } from "@/core/entities/classroom.entity";
import { Edit } from "@carbon/icons-react";
import { Numeral, StatusIndicator } from "@/shared/ui/kit";
import type { ClassroomExamGroup } from "../domain/classroomExamGroups";
import { ClassroomExamList, type ClassroomExamRowContent } from "./ClassroomExamList";

type Props = { contests: BoundContest[]; nowMs: number; onOpen: (contestId: string) => void };
const SECTIONS = [
  ["running", "進行中"], ["upcoming", "即將開始"], ["drafts", "草稿"], ["ended", "已結束"],
] as const;

export function TeacherExamList({ contests, nowMs, onOpen }: Props) {
  const { t, i18n } = useTranslation("classroom");
  const language = i18n?.language || "zh-TW";
  const dateFormat = new Intl.DateTimeFormat(language, { month: "numeric", day: "numeric" });
  const timeFormat = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  function formatSchedule(exam: BoundContest) {
    const start = Date.parse(exam.contestStartTime);
    const end = Date.parse(exam.contestEndTime);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
    return (
      dateFormat.format(start) +
      " " +
      timeFormat.format(start) +
      " – " +
      (dateFormat.format(start) === dateFormat.format(end) ? "" : dateFormat.format(end) + " ") +
      timeFormat.format(end)
    );
  }

  function describe(exam: BoundContest, group: ClassroomExamGroup): ClassroomExamRowContent {
    if (group === "running" || group === "upcoming") {
      const typeLabel =
        exam.contestType === "paper_exam"
          ? t("exams.paper", "一般測驗")
          : t("exams.codingExam", "程式考試");
      const schedule = formatSchedule(exam);
      return {
        meta: schedule ? `${typeLabel} · ${schedule}` : typeLabel,
        trailing:
          group === "running" && exam.submittedCount !== null ? (
            <Numeral
              size="md"
              value={exam.submittedCount}
              suffix={t("classroomPage.submittedSuffix", "/ {{total}} 交卷", { total: exam.participantCount })}
            />
          ) : undefined,
      };
    }
    if (group === "drafts") {
      return {
        meta: t("exams.unpublished", "未發布") + (exam.contestType === "paper_exam" ? " · " + t("exams.paper", "一般測驗") : ""),
        trailing: <StatusIndicator icon={Edit}>{t("classroomPage.status.draft", "草稿")}</StatusIndicator>,
      };
    }
    return {
      meta:
        exam.submittedCount !== null
          ? t("exams.submittedProgress", "{{submitted}} / {{total}} 交卷", { submitted: exam.submittedCount, total: exam.participantCount })
          : undefined,
      trailing: exam.automaticResults && exam.individualDurationMinutes
        ? <StatusIndicator>{t("exams.ended", "已結束")}</StatusIndicator>
        : exam.automaticResults && !exam.resultsPublished
        ? <StatusIndicator tone="accent">{t("exams.judging", "評測中")}</StatusIndicator>
        : exam.resultsPublished
        ? <StatusIndicator tone="success">{t("classroomPage.status.resultsPublished", "成績已公布")}</StatusIndicator>
        : <StatusIndicator>{t("classroomPage.status.resultsUnpublished", "成績未公布")}</StatusIndicator>,
    };
  }

  return (
    <ClassroomExamList
      contests={contests}
      nowMs={nowMs}
      sections={SECTIONS.map(([group, fallback]) => [group, t("classroomPage.groups." + group, fallback)] as const)}
      emptyLabel={t("exams.empty", "尚無考試")}
      describe={describe}
      onOpen={(exam) => onOpen(exam.contestId)}
    />
  );
}
