import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ScoreBands } from "./ScoreBands";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? key + " " + Object.values(values).join(" ") : key) }),
}));

const bands = [
  { rangeLabel: "0-9%", count: 1 },
  { rangeLabel: "10-19%", count: 0 },
  { rangeLabel: "90-100%", count: 4 },
];

it("lists the bands from the top score down, each with its head count", () => {
  render(<ScoreBands bands={bands} average={62.5} maxTotal={100} />);
  const rows = screen.getAllByRole("listitem");
  expect(rows.map((row) => within(row).getByText(/–/).textContent)).toEqual(["90–100", "10–19", "0–9"]);
  expect(within(rows[0]).getByText("examWorkspace.results.people 4")).toBeVisible();
  expect(rows[0].querySelector("[data-bar]")).toHaveStyle({ width: "100%" });
  expect(rows[2].querySelector("[data-bar]")).toHaveStyle({ width: "25%" });
});

it("marks the average where it falls on the score scale", () => {
  render(<ScoreBands bands={bands} average={62.5} maxTotal={100} />);
  const mark = screen.getByText("examWorkspace.results.averageMark 62.50").closest("[data-average]");
  expect(mark).toHaveStyle({ top: "37.5%" });
});

it("leaves the average out when nobody has a total", () => {
  render(<ScoreBands bands={bands} average={null} maxTotal={100} />);
  expect(document.querySelector("[data-average]")).toBeNull();
});
