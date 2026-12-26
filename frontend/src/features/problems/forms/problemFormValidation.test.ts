import { expect, it } from "vitest";
import { DEFAULT_PROBLEM_FORM_VALUES, type ProblemFormSchema } from "./problemFormSchema";
import { problemFormSchema } from "./problemFormValidation";

it("validates and preserves editor cases, languages and new tags", () => {
  const form: ProblemFormSchema = {
    ...DEFAULT_PROBLEM_FORM_VALUES,
    title: "Sort",
    newTagNames: ["arrays"],
    testCases: [{ input: "2 1", output: "1 2", isSample: true, explanation: "Ascending", order: 0 }],
    languageConfigs: [{ language: "cpp", templateCode: "", isEnabled: true, order: 0 }],
  };
  expect(problemFormSchema.parse(form)).toEqual(form);
  expect(problemFormSchema.safeParse({ ...form, testCases: [{ input: "2 1", isSample: true }] }).success).toBe(false);
});
