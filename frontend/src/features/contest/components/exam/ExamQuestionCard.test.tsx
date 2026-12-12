import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { ExamQuestion, ExamQuestionGroup } from "@/core/entities/contest.entity";

import { ExamQuestionCard } from "./ExamQuestionCard";

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({
    t: (key: string, options?: string | { index?: string | number }) =>
      typeof options === "string" ? options : key === "answering.submit.questionPreview" ? `Question ${options?.index}` : key,
    i18n: { language: "zh-TW" },
  }),
}));

vi.mock("@/shared/ui/markdown/MarkdownRenderer", () => ({
  default: ({
    children,
    enableMath,
  }: {
    children: ReactNode;
    enableMath?: boolean;
  }) => (
    <div data-testid="markdown-preview" data-enable-math={enableMath ? "true" : "false"}>
      {children}
    </div>
  ),
}));

const createQuestion = (
  answerFormat: ExamQuestion["answerFormat"],
  partial: Partial<ExamQuestion> = {},
): ExamQuestion => ({
  id: "q1",
  contestId: "contest-1",
  questionType: "essay",
  prompt: "Explain",
  options: [],
  explanation: "",
  score: 10,
  order: 1,
  groupId: null,
  orderInGroup: null,
  answerFormat,
  createdAt: "",
  updatedAt: "",
  ...partial,
});

describe("ExamQuestionCard", () => {
  it("keeps options answerable without a prompt or missing-content placeholder", () => {
    const onAnswerChange = vi.fn();
    render(<ExamQuestionCard
      question={createQuestion("plain_text", { questionType: "single_choice", prompt: "", options: ["Alpha", "Beta"] })}
      index={10} onAnswerChange={onAnswerChange}
    />);
    expect(screen.getByText("11.")).toBeInTheDocument();
    expect(screen.queryByText("answering.question.promptEmpty")).toBeNull();
    fireEvent.click(screen.getAllByRole("radio")[1]);
    expect(onAnswerChange).toHaveBeenCalledWith("q1", 1, "single_choice", "plain_text");
  });
  it("shows the parent and subquestion labels while saving to the original question ID", () => {
    const onAnswerChange = vi.fn();
    render(<ExamQuestionCard
      question={createQuestion("plain_text", { groupId: "g" })}
      group={{ id: "g", title: "", sharedStemMarkdown: "Shared instructions", totalScore: 8 } as ExamQuestionGroup}
      showGroupStem groupLabel="7" displayLabel="7(b)" index={7}
      onAnswerChange={onAnswerChange}
    />);
    expect(screen.getByText("7.")).toBeInTheDocument();
    expect(screen.getByText("7(b).")).toBeInTheDocument();
    expect(screen.getByText("Shared instructions")).toBeInTheDocument();
    expect(screen.getByTestId("exam-answer-input-q1")).toBeInTheDocument();
  });

  it("uses the same document editor for legacy markdown answers", () => {
    render(
      <ExamQuestionCard
        question={createQuestion("markdown")}
        index={0}
        answer="**answer**"
      />,
    );

    expect(screen.queryByText("預覽")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveTextContent("**answer**");
    expect(screen.getByRole("button", { name: "插入內容" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "分式" })).not.toBeInTheDocument();
  });

  it("renders choice options through markdown math renderer", () => {
    render(
      <ExamQuestionCard
        question={createQuestion("plain_text", {
          questionType: "single_choice",
          options: ["$\\frac{\\pi}{5}$", "$\\frac{2\\pi}{5}$"],
          correctAnswer: 1,
        })}
        index={0}
      />,
    );

    const optionPreview = screen
      .getAllByTestId("markdown-preview")
      .find((node) => node.textContent === "$\\frac{\\pi}{5}$");
    expect(optionPreview).toBeInTheDocument();
    expect(optionPreview).toHaveAttribute("data-enable-math", "true");
  });

  it("renders open document answers without exposing markdown editing", () => {
    const onAnswerChange = vi.fn();
    const { container } = render(
      <ExamQuestionCard
        question={createQuestion("open_document")}
        index={0}
        onAnswerChange={onAnswerChange}
      />,
    );

    expect(screen.getByTestId("exam-answer-input-q1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /插入內容/ })).toBeInTheDocument();
    expect(screen.queryByText("預覽")).not.toBeInTheDocument();
    expect(container.querySelector("textarea")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /插入內容/ }));

    expect(screen.getByRole("menuitem", { name: /editorTools\.block/ })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /editorTools\.inline/ })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /editorTools\.code/ })).toBeInTheDocument();
    expect(screen.queryByText(/LaTeX/i)).not.toBeInTheDocument();
  });
});

describe("workspace answering", () => {
  it("separates the prompt from the live answer and keeps navigation beside the answer", () => {
    const changed = vi.fn();
    render(<ExamQuestionCard layout="workspace" question={createQuestion("plain_text")} index={0} answer="draft" onAnswerChange={changed} footer={<button>Next question</button>} />);
    const answer = screen.getByRole("region", { name: "answering.question.answerLabel" });
    expect(answer).not.toHaveTextContent("Explain");
    expect(answer).not.toContainElement(screen.getByRole("button", { name: "Next question" }));
    expect(screen.getByRole("button", { name: "Next question" })).toBeVisible();
    expect(screen.getByRole("textbox")).toHaveTextContent("draft");
    expect(screen.getByRole("button", { name: "插入內容" })).toBeInTheDocument();
  });
  it("retains numeric choice values used by the existing save API", () => {
    const changed = vi.fn();
    render(<ExamQuestionCard layout="workspace" question={createQuestion("plain_text", { questionType: "true_false" })} index={0} onAnswerChange={changed} />);
    fireEvent.click(screen.getByRole("radio", { name: "answering.question.falseOption" }).parentElement!);
    expect(changed).toHaveBeenCalledWith("q1", 1, "true_false", "plain_text");
  });
  it("changes questions without reusing the previous textarea value", () => {
    const { rerender } = render(<ExamQuestionCard layout="workspace" question={createQuestion("plain_text")} index={0} answer="first answer" />);
    rerender(<ExamQuestionCard layout="workspace" question={createQuestion("plain_text", { id: "q2" })} index={1} answer="second answer" />);
    expect(screen.getByRole("textbox")).toHaveTextContent("second answer");
    expect(screen.getByRole("textbox")).not.toHaveTextContent("first answer");
  });
});

it("selects multiple options in the exam answer pane", () => {
  const changed = vi.fn();
  render(<ExamQuestionCard layout="answer" question={createQuestion("plain_text", {questionType:"multiple_choice",options:["Alpha","Beta"]})}
    index={0} answer={[0]} onAnswerChange={changed} />);
  const answer = screen.getByRole("region", { name: "作答" });
  expect(answer).toContainElement(screen.getByRole("checkbox",{name:/Beta/}));
  fireEvent.click(screen.getByRole("checkbox",{name:/Beta/}));
  expect(changed).toHaveBeenCalledWith("q1",[0,1],"multiple_choice","plain_text");
});

it.each(["single_choice", "multiple_choice", "true_false"] as const)("keeps %s options below the statement", (questionType) => {
  render(<ExamQuestionCard layout="answer" question={createQuestion("plain_text", { questionType, options: ["A", "B"] })}
    index={0} answer={null} />);
  expect(screen.queryByRole("separator")).toBeNull();
  expect(screen.getByRole("region", { name: "作答" })).toBeVisible();
});

it("lets the student resize the statement against a written answer", () => {
  render(<ExamQuestionCard layout="answer" question={createQuestion("plain_text")}
    index={0} answer="" onAnswerChange={vi.fn()} />);
  const handle = screen.getByRole("separator", { name: "調整題目區寬度" });
  expect(handle).toHaveAttribute("aria-valuenow", "42");
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(handle).toHaveAttribute("aria-valuenow", "44");
  expect(screen.getByRole("region", { name: "題目內容" })).toBeVisible();
  expect(screen.getByRole("region", { name: "作答" })).toBeVisible();
});
