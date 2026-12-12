import { useTranslation } from "react-i18next";
import { StatusIndicator } from "@/shared/ui/kit";
import { STUDENT_EXAM_STATUS_TONE, type StudentExamStatus } from "../domain/studentExamStatus";

const KEY: Record<StudentExamStatus, [string, string]> = {
  upcoming: ["exams.notStarted", "未開始"],
  running: ["exams.running", "進行中"],
  submitted: ["exams.submitted", "已交卷"],
  unpublished: ["exams.resultsUnpublished", "成績未公布"],
  published: ["exams.resultsPublished", "成績已公布"],
  absent: ["exams.absent", "未參加"],
};

/** The one way a student sees an exam's status: the class list, its preview, the exam page and the report. */
export function StudentExamStatusLabel({ status }: { status: StudentExamStatus }) {
  const { t } = useTranslation("classroom");
  const [key, fallback] = KEY[status];
  return <StatusIndicator tone={STUDENT_EXAM_STATUS_TONE[status]}>{t(key, fallback)}</StatusIndicator>;
}
