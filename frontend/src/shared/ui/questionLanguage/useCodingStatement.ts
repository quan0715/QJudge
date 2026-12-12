import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import { useQuestionLanguage } from "./useQuestionLanguage";

export function useCodingStatement(contestId: string, problem: CodingProblemDetail) {
  const selection = useQuestionLanguage(contestId, problem);
  const fields = selection.fields;
  const statementProblem = fields ? {
    ...problem,
    title: fields.title ?? problem.title,
    description: fields.description ?? problem.description,
    inputDescription: fields.input_description ?? problem.inputDescription,
    outputDescription: fields.output_description ?? problem.outputDescription,
    hint: fields.hint ?? problem.hint,
  } : problem;
  return { selection, statementProblem };
}
