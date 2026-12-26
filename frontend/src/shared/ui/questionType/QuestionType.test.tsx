import { render, renderHook, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { QuestionType } from "./QuestionType";
import { useQuestionTypeLabel } from "./questionKinds";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, fallback?: string) => (key === "questionType.label.single_choice" ? "單選題" : fallback ?? key) }),
}));

it("shows icon and label by default", () => {
  const { container } = render(<QuestionType type="single_choice" />);
  expect(screen.getByText("單選題")).toBeVisible();
  expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
});

it("shows the label alone", () => {
  const { container } = render(<QuestionType type="single_choice" display="label" />);
  expect(screen.getByText("單選題")).toBeVisible();
  expect(container.querySelector("svg")).toBeNull();
});

it("shows the icon alone, named by its label", () => {
  render(<QuestionType type="single_choice" display="icon" />);
  expect(screen.getByRole("img", { name: "單選題" })).toBeInTheDocument();
  expect(screen.queryByText("單選題")).toBeNull();
});

it("covers coding questions and groups", () => {
  render(<><QuestionType type="coding" /><QuestionType type="group" /></>);
  expect(screen.getByText("questionType.label.coding")).toBeVisible();
  expect(screen.getByText("questionType.label.group")).toBeVisible();
});

it("gives plain text labels for selects and summaries", () => {
  const { result } = renderHook(() => useQuestionTypeLabel());
  expect(result.current("single_choice")).toBe("單選題");
});

it("hides a decorative icon when the surrounding control already names the question", () => {
  render(<button type="button">1. Boolean operations<QuestionType type="single_choice" display="icon" decorative /></button>);
  expect(screen.getByRole("button", { name: "1. Boolean operations" })).toBeInTheDocument();
  expect(screen.queryByRole("img")).toBeNull();
});
