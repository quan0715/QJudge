import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { BatchQuestionState } from "./batchGradingModel";
import { BatchGradingQuestionNotice } from "./BatchGradingQuestionNotice";

const state = (overrides: Partial<BatchQuestionState>): BatchQuestionState => ({
  questionId: "q1",
  label: "Q1",
  index: 1,
  status: "running",
  ungradedCount: 3,
  writtenCount: 0,
  ...overrides,
});

describe("BatchGradingQuestionNotice", () => {
  it("renders running notice", () => {
    render(<BatchGradingQuestionNotice state={state({})} />);
    expect(screen.getByText("grading.batch.noticeRunning")).toBeInTheDocument();
  });

  it("renders approval notice", () => {
    render(
      <BatchGradingQuestionNotice state={state({ status: "awaiting-approval" })} />,
    );
    expect(screen.getByText("grading.batch.noticeAwaitingApproval")).toBeInTheDocument();
  });

  it("renders nothing for a fully written question", () => {
    const { container } = render(
      <BatchGradingQuestionNotice state={state({ status: "completed", ungradedCount: 0 })} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("a failure shows its reason and no fill button", () => {
    render(<BatchGradingQuestionNotice state={state({ status: "failed", error: "模型逾時", ungradedCount: 4 })} />);
    expect(screen.getByText("grading.batch.noticeFailed")).toBeInTheDocument();
    expect(screen.getByText("模型逾時")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("a stopped run leaves no reminder", () => {
    const { container } = render(<BatchGradingQuestionNotice state={state({ status: "cancelled", ungradedCount: 11 })} />);
    expect(container).toBeEmptyDOMElement();
  });
});
