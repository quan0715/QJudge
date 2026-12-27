import type { ExamQuestion } from "@/core/entities/contest.entity";
import type { ExamAnswerGrading } from "@/infrastructure/api/repositories/examAnswers.repository";
import type { GradingAnswerRow } from "./gradingTypes";

import { buildPaperQuestionLabels } from "@/features/contest/domain/paperQuestionLabels";

export function buildGradingRows(
  allAnswers: ExamAnswerGrading[],
  questions: ExamQuestion[],
  participantMap?: Map<string, { username: string; displayName: string }>,
): GradingAnswerRow[] {
  const labels = buildPaperQuestionLabels(questions);
  const questionsMap = new Map(questions.map(q => [q.id, q]));
  return allAnswers.map((a) => {
    const q = questionsMap.get(a.questionId);
    if (!q) throw new Error("The exam questions and answers do not match. Reload the exam.");
    const qType = q.questionType;
    const isAuto =
      qType === "true_false" ||
      qType === "single_choice" ||
      qType === "multiple_choice";

    const studentId = a.participantUserId;
    const student = participantMap?.get(studentId);
    const studentUsername = student?.username ?? "unknown";
    const studentDisplayName = student?.displayName ?? studentUsername;

    return {
      id: a.id,
      studentId,
      studentUsername,
      studentDisplayName,
      questionId: a.questionId,
      questionIndex: q.order + 1,
      questionLabel: labels.get(a.questionId)?.label,
      questionGroupId: q.groupId,
      questionPrompt: q.gradingPrompt ?? q.prompt ?? "",
      questionExplanation: q.explanation ?? "",
      questionExplanationDocument: q.explanationDocument ?? null,
      questionType: qType,
      answerFormat: q.answerFormat,
      questionOptions: q.options ?? [],
      maxScore: q.score,
      effectiveMaxScore: q.effectiveMaxScore,
      scorePolicy: q.scorePolicy ?? "normal",
      answerContent: a.answer,
      score: a.score,
      feedback: a.feedback ?? "",
      gradedBy: a.gradedByUsername,
      gradedAt: a.gradedAt,
      isAiGraded: a.isAiGraded,
      isAutoGraded: isAuto && a.score !== null,
      correctAnswer: q.correctAnswer ?? null,
      referenceAnswerDocument: q.referenceAnswerDocument ?? null,
    };
  });
}
