import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ResultsHero } from "./ResultsHero";

const stats = [
  { label: "最高", value: "98" },
  { label: "最低", value: "12" },
  { label: "未滿 60", value: "3", unit: "人" },
  { label: "已批改", value: "30 / 32" },
];

function renderHero(overrides: Partial<Parameters<typeof ResultsHero>[0]> = {}) {
  return render(
    <ResultsHero kicker="班平均" chip="中位數 64" value={71.4} suffix="/ 100" stats={stats} loading={false}
      chart={<div data-testid="chart" />} chartTitle="總分分布"
      legend={[{ grade: "pass", label: "已及格" }, { grade: "low", label: "需要注意" }]} {...overrides} />,
  );
}

it("splits the lead figure into its whole part and its fraction", () => {
  renderHero();
  expect(screen.getByText("71")).toBeInTheDocument();
  expect(screen.getByText(".4")).toBeInTheDocument();
  expect(screen.getByText("/ 100")).toBeInTheDocument();
  expect(screen.getByText("中位數 64")).toBeInTheDocument();
});

it("shows a dash without a value", () => {
  renderHero({ value: null });
  expect(screen.getByText("—")).toBeInTheDocument();
});

it("lists the four stats, the chart and its legend", () => {
  renderHero();
  for (const stat of stats) expect(screen.getByText(stat.label)).toBeInTheDocument();
  expect(screen.getByText("30 / 32")).toBeInTheDocument();
  expect(screen.getByTestId("chart")).toBeInTheDocument();
  expect(screen.getByText("總分分布")).toBeInTheDocument();
  expect(screen.getByText("已及格")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "班平均" })).toBeInTheDocument();
});

it("marks itself busy and hides the figure while loading", () => {
  renderHero({ loading: true });
  expect(screen.getByRole("region", { name: "班平均" })).toHaveAttribute("aria-busy", "true");
  expect(screen.queryByText("71")).toBeNull();
  expect(screen.queryByTestId("chart")).toBeNull();
});

it("shows a count beside a legend entry when given", () => {
  renderHero({ legend: [{ grade: "low", label: "未滿 40%", count: "2 人" }, { grade: "high", label: "80% 以上" }] });
  expect(screen.getByText("未滿 40%").closest("li")).toHaveTextContent("未滿 40%2 人");
  expect(screen.getByText("80% 以上").closest("li")).toHaveTextContent(/^80% 以上$/);
});
