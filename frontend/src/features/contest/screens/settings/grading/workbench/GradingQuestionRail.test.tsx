import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AppShell } from "@/shared/ui/kit";
import { GradingQuestionRail, type GradingRailUnit } from "./GradingQuestionRail";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown, options?: Record<string, unknown>) => {
      const text = typeof fallback === "string" ? fallback : key;
      const values = (typeof fallback === "object" ? fallback : options) as Record<string, unknown> | undefined;
      return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values?.[name] ?? ""));
    },
  }),
}));

const originalMatchMedia = window.matchMedia;
afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

function mockViewport(narrow: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("672px") ? narrow : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

const units: GradingRailUnit[] = [
  { id: "u1", number: "1", title: "Hello", graded: 50, total: 50 },
  { id: "u2", number: "2", title: "Loops", graded: 12, total: 50, appealsAwaiting: 2 },
  { id: "u3", number: "3", title: "Bill", graded: 0, total: 50, aiStatus: "running" },
  { id: "u4", number: "4", title: "Sort", graded: 3, total: 50, aiStatus: "failed" },
];

const rail = (props: Partial<Parameters<typeof GradingQuestionRail>[0]> = {}) => (
  <GradingQuestionRail title="批改列表" units={units} activeId="u2" disabled={false} onSelect={vi.fn()} {...props} />
);

it("lists each question with its number, title and how many answers are graded", () => {
  render(rail());
  const list = screen.getByRole("navigation", { name: "題目" });
  const rows = within(list).getAllByRole("button");
  expect(rows).toHaveLength(4);
  expect(rows[1]).toHaveTextContent("2");
  expect(rows[1]).toHaveTextContent("Loops");
  expect(rows[1]).toHaveTextContent("12/50");
  expect(rows[1]).toHaveAttribute("aria-current", "page");
  expect(rows[0]).not.toHaveAttribute("aria-current");
  expect(rows[1]).toHaveAccessibleName("2. Loops，12 / 50，待回覆申訴 2");
});

it("marks graded questions, AI work and appeals waiting for a reply", () => {
  render(rail());
  const [done, appealed, running, failed] = within(screen.getByRole("navigation", { name: "題目" })).getAllByRole("button");
  expect(done).toHaveAttribute("data-state", "done");
  expect(appealed).toHaveAttribute("data-state", "todo");
  expect(appealed).toHaveAttribute("data-appeal", "true");
  expect(running).toHaveAttribute("data-ai", "running");
  expect(running).toHaveAccessibleName("3. Bill，0 / 50，AI 批改中");
  expect(failed).toHaveAccessibleName("4. Sort，3 / 50，AI 失敗");
});

it("switches to the question that is clicked, but not while saving", () => {
  const onSelect = vi.fn();
  const { rerender } = render(rail({ onSelect }));
  fireEvent.click(screen.getByRole("button", { name: /^3\. Bill/ }));
  expect(onSelect).toHaveBeenCalledWith("u3");
  rerender(rail({ onSelect, disabled: true }));
  expect(screen.getByRole("button", { name: /^1\. Hello/ })).toBeDisabled();
});

it("sits in the sidebar's second level, titled, with the sidebar folded to icons", () => {
  mockViewport(false);
  render(
    <AppShell sidebar={<a href="/grade">批改</a>}>
      {rail()}
      <p>作答區</p>
    </AppShell>,
  );
  const aside = screen.getByRole("complementary", { name: "批改列表" });
  expect(aside).toHaveAttribute("data-level", "secondary");
  expect(within(aside).getByRole("heading", { name: "批改列表" })).toBeInTheDocument();
  expect(screen.getByRole("main")).not.toContainElement(aside);
  expect(screen.getByRole("button", { name: "展開側欄" })).toHaveAttribute("aria-expanded", "false");
});

it("stays in the page on phones", () => {
  mockViewport(true);
  render(
    <AppShell sidebar={<a href="/grade">批改</a>}>
      {rail()}
    </AppShell>,
  );
  expect(screen.getByRole("main")).toContainElement(screen.getByRole("navigation", { name: "題目" }));
});
