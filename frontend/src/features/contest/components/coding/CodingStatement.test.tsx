import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import { CodingStatement } from "./CodingStatement";

const problem: CodingProblemDetail = {
  id: "p1", title: "Sum", description: "Add `a` and `b`.", inputDescription: "Two integers",
  difficulty: "easy", tags: [], isSolved: false, languageConfigs: [], testCases: [],
  sourceLanguage: "en",
  translations: { "zh-TW": { title: "加總", description: "把 `a` 和 `b` 相加。", input_description: "兩個整數" } },
};

beforeEach(() => sessionStorage.clear());

it("shows the translation in the interface language and switches to the original", () => {
  render(<CodingStatement problem={problem} problemLabel="A" contestId="c1" />);
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("加總");
  expect(screen.getByText("兩個整數")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "translations.showOriginal" }));
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Sum");
  expect(screen.getByText("Two integers")).toBeVisible();
  expect(screen.getByRole("button", { name: "translations.showTranslation" })).toBeVisible();
});

it("remembers the original per question for this tab", () => {
  const first = render(<CodingStatement problem={problem} problemLabel="A" contestId="c1" />);
  fireEvent.click(screen.getByRole("button", { name: "translations.showOriginal" }));
  first.unmount();
  render(<CodingStatement problem={problem} problemLabel="A" contestId="c1" />);
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Sum");
});

it("shows no switch when the question is already in the interface language or has no translation", () => {
  const { rerender } = render(<CodingStatement problem={{ ...problem, sourceLanguage: "zh-TW" }} problemLabel="A" contestId="c1" />);
  expect(screen.queryByRole("button", { name: "translations.showOriginal" })).toBeNull();
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Sum");
  rerender(<CodingStatement problem={{ ...problem, translations: {} }} problemLabel="A" contestId="c1" />);
  expect(screen.queryByRole("button", { name: "translations.showOriginal" })).toBeNull();
});
