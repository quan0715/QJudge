import { ContestRuntimeNavigatorProvider, useContestRuntimeNavigator } from "../../contexts";
import { StudentQuestionList } from "../workspace/StudentQuestionList";
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExamItem } from "../../types/exam.types";
import { PaperExamCore } from "./PaperExamCore";

function RegisteredQuestions() {
  const navigator = useContestRuntimeNavigator();
  return navigator && <StudentQuestionList navigator={navigator} collapsed={false} />;
}

const items: ExamItem[] = [0,1,2].map(index => ({ kind: "question", data: { id: String(index), contestId: "c", questionType: "essay", prompt: "Question", options: [], explanation: "", score: 5, order: index, createdAt: "", updatedAt: "" } }));

describe("paper answering navigation", () => {
  it("uses a deep link initially, then allows navigation; later links still work", () => {
    const props = { items, answeredIds: new Set<string>(), styles: {}, renderItem: (_item: ExamItem, index: number, footer?: ReactNode) => <><h1>Question {index + 1}</h1>{footer}</> };
    const page = (syncIndex: number) => (
      <ContestRuntimeNavigatorProvider>
        <RegisteredQuestions />
        <PaperExamCore {...props} syncIndex={syncIndex} />
      </ContestRuntimeNavigatorProvider>
    );
    const { rerender } = render(page(1));
    expect(screen.getByRole("heading")).toHaveTextContent("Question 2");
    fireEvent.click(screen.getByRole("button", { name: "answering.navigation.nextQuestion" }));
    expect(screen.getByRole("heading")).toHaveTextContent("Question 3");
    fireEvent.click(screen.getByRole("button", { name: /^1(?![0-9])/ }));
    expect(screen.getByRole("heading")).toHaveTextContent("Question 1");
    rerender(page(2));
    expect(screen.getByRole("heading")).toHaveTextContent("Question 3");
  });
});
