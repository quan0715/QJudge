import { useExamRehearsal } from "@/features/contest/contexts/ExamRehearsal";
import * as submissions from "@/infrastructure/api/repositories/submission.repository";

// Dispatch, polling, history and details must always follow the active exam session.
export function useSubmissionApi() {
  return useExamRehearsal()
    ? { scope: "rehearsal" as const, api: submissions.rehearsalSubmissions }
    : { scope: "official" as const, api: submissions };
}
