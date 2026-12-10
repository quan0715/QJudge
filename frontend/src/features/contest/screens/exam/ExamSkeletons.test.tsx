import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
import { ExamStepSkeleton } from "./ExamSkeletons";

it("draws the results page's own frame while it loads: rolling digits, a ghost chart and placeholder rows", () => {
  const { container } = render(<ExamStepSkeleton step="results" />);
  expect(container.querySelector("[data-rolling]")).not.toBeNull();
  expect(container.querySelector("[data-chart-skeleton]")).not.toBeNull();
  expect(container.querySelectorAll("[data-results-skeleton] > *").length).toBeGreaterThan(3);
  expect(container).toHaveTextContent("examWorkspace.results.gradeLow");
  expect(container.querySelectorAll("[data-count-hold]")).toHaveLength(4);
});

it("keeps the dashboard placeholder for the grading step", () => {
  const { container } = render(<ExamStepSkeleton step="grade" />);
  expect(container).not.toBeEmptyDOMElement();
});
