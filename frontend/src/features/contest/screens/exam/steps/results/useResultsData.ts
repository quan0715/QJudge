import { useTeacherStandings } from "../useTeacherStandings";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { useContestAdmin } from "../../../../contexts";
import { useGradingData } from "../../../settings/grading";
import { buildCodingResults } from "./codingResults";
import { buildPaperResults } from "./paperResults";
import type { ResultsData } from "./resultsModel";

const EMPTY: ResultsData = { questions: [], students: [], cells: new Map() };

/** Every student's score on every question: graded answers for paper exams, standings for coding ones. */
export function useResultsData(contest: ContestDetail | null | undefined) {
  const { t } = useTranslation("contest");
  const { participants } = useContestAdmin();
  const isPaper = contest?.contestType === "paper_exam";
  const grading = useGradingData({ participantsOverride: participants, refetchOnParticipantsChange: false });
  const standings = useTeacherStandings(contest);
  const labels = useMemo(() => ({
    unanswered: t("examWorkspace.results.unanswered"),
    other: t("examWorkspace.results.other"),
    full: t("examWorkspace.results.full"),
    partial: t("examWorkspace.results.partial"),
    zero: t("examWorkspace.results.zero"),
    ungraded: t("examWorkspace.results.ungraded"),
    pending: t("examWorkspace.results.pending"),
    notSubmitted: t("examWorkspace.results.notSubmitted"),
  }), [t]);
  const { questionProgress, students, answersByQuestion } = grading;
  const data = useMemo(() => {
    if (isPaper) return buildPaperResults({ questionProgress, students, answersByQuestion }, labels);
    return standings.data ? buildCodingResults(standings.data, labels) : EMPTY;
  }, [isPaper, questionProgress, students, answersByQuestion, standings.data, labels]);
  const totals = useMemo(() => data.students.flatMap((student) => (student.total === null ? [] : [student.total])), [data]);
  return {
    data,
    totals,
    standings,
    isPaper,
    loading: isPaper ? grading.loading : standings.isLoading,
    error: isPaper ? (grading.error ? t("paperExamProblems.loadFailed") : null) : standings.error instanceof Error ? standings.error.message : null,
  };
}
