import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { WorkbenchQuestionStrip, type StripUnit } from "./WorkbenchQuestionStrip";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown, options?: Record<string, unknown>) => {
      const text = typeof fallback === "string" ? fallback : key;
      const values = (typeof fallback === "object" ? fallback : options) as Record<string, unknown> | undefined;
      return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values?.[name] ?? ""));
    },
  }),
}));

const units: StripUnit[] = [
  { id: "u1", number: "1", title: "Hello", graded: 50, total: 50 },
  { id: "u2", number: "2", title: "Loops", graded: 12, total: 50, appealsAwaiting: 2 },
  { id: "u3", number: "3", title: "Bill", graded: 0, total: 50, aiStatus: "running" },
];

it("lists every question number and marks the current one", () => {
  render(<WorkbenchQuestionStrip units={units} activeId="u2" disabled={false} onSelect={vi.fn()} />);
  const buttons = screen.getAllByRole("button");
  expect(buttons.map((button) => button.textContent)).toEqual(["1", "2", "3"]);
  expect(buttons[1]).toHaveAttribute("aria-current", "page");
  expect(buttons[0]).not.toHaveAttribute("aria-current");
});

it("shows which questions are fully graded, have appeals to answer, or are being graded by AI", () => {
  render(<WorkbenchQuestionStrip units={units} activeId="u1" disabled={false} onSelect={vi.fn()} />);
  const [done, appealed, running] = screen.getAllByRole("button");
  expect(done).toHaveAttribute("data-state", "done");
  expect(appealed).toHaveAttribute("data-state", "todo");
  expect(appealed).toHaveAttribute("data-appeal", "true");
  expect(running).toHaveAttribute("data-ai", "running");
  expect(appealed).toHaveAccessibleName("2. Loops，12 / 50，待回覆申訴 2");
});

it("switches to the question that is clicked", () => {
  const onSelect = vi.fn();
  render(<WorkbenchQuestionStrip units={units} activeId="u1" disabled={false} onSelect={onSelect} />);
  fireEvent.click(screen.getByRole("button", { name: /^3\. Bill/ }));
  expect(onSelect).toHaveBeenCalledWith("u3");
});

it("cannot switch while a save is in progress", () => {
  render(<WorkbenchQuestionStrip units={units} activeId="u1" disabled onSelect={vi.fn()} />);
  expect(screen.getAllByRole("button").every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
});
