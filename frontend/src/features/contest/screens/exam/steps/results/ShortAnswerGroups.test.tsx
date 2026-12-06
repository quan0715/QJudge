import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { AnswerGroups } from "./resultsModel";
import { ShortAnswerGroups } from "./ShortAnswerGroups";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? key + " " + JSON.stringify(values) : key) }),
}));

const groups: AnswerGroups = {
  full: [{ text: "18", count: 24 }, { text: "18 ", count: 3 }],
  partial: [],
  zero: [{ text: "17", count: 8 }, { text: "", count: 2, otherKinds: 2 }],
  ungraded: 1,
  unanswered: 3,
};

it("lists answers under the score they earned", () => {
  render(<ShortAnswerGroups groups={groups} />);
  const full = screen.getByRole("list", { name: "examWorkspace.results.full" });
  expect(within(full).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["1824", "18␣3"]);
  expect(screen.queryByRole("list", { name: "examWorkspace.results.partial" })).toBeNull();
});

it("shows the folded row and the footer", () => {
  render(<ShortAnswerGroups groups={groups} />);
  expect(screen.getByText(/otherKinds.*"count":2/)).toBeVisible();
  expect(screen.getByText(/shortFooter.*"unanswered":3.*"ungraded":1/)).toBeVisible();
});

it("marks spaces at the edges of an answer so they can be seen", () => {
  render(<ShortAnswerGroups groups={{ ...groups, full: [{ text: " 18\t", count: 1 }] }} />);
  const full = screen.getByRole("list", { name: "examWorkspace.results.full" });
  expect(within(full).getByRole("listitem").textContent).toBe("␣18⇥1");
});
