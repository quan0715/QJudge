import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { ExamStepSkeleton } from "./ExamSkeletons";

it("draws nothing while the results step loads, which brings its own layout", () => {
  const { container } = render(<ExamStepSkeleton step="results" />);
  expect(container).toBeEmptyDOMElement();
});

it("keeps the dashboard placeholder for the grading step", () => {
  const { container } = render(<ExamStepSkeleton step="grade" />);
  expect(container).not.toBeEmptyDOMElement();
});
