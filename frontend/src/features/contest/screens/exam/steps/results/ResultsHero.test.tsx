import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ChartColumn, UserMultiple } from "@carbon/icons-react";
import { ResultsHero } from "./ResultsHero";

const onQuestions = vi.fn();
const views = [
  { key: "students", label: "學生分布", icon: UserMultiple, pressed: true, onSelect: vi.fn() },
  { key: "questions", label: "題目分布", icon: ChartColumn, pressed: false, onSelect: onQuestions },
];
const stats = [
  { label: "中位數", value: "64" },
  { label: "最高", value: "98" },
  { label: "最低", value: "12" },
  { label: "未滿 60", value: "3", unit: "人" },
];

function renderHero(overrides: Partial<Parameters<typeof ResultsHero>[0]> = {}) {
  return render(
    <ResultsHero kicker="班平均" viewsLabel="顯示方式" value={71.4} suffix="/ 100" views={views} stats={stats} loading={false}
      chart={<div data-testid="chart" />} chartTitle="總分分布"
      legend={[{ grade: "pass", label: "已及格" }, { grade: "low", label: "需要注意" }]} {...overrides} />,
  );
}

it("splits the lead figure into its whole part and its fraction", () => {
  renderHero();
  expect(screen.getByText("71")).toBeInTheDocument();
  expect(screen.getByText(".4")).toBeInTheDocument();
  expect(screen.getByText("/ 100")).toBeInTheDocument();
});

it("shows a dash without a value", () => {
  renderHero({ value: null });
  expect(screen.getByText("—")).toBeInTheDocument();
});

it("switches views from the slash-separated names above the lead", () => {
  renderHero();
  const group = screen.getByRole("group", { name: "顯示方式" });
  expect(group).toHaveTextContent("學生分布/題目分布");
  expect(screen.getByRole("button", { name: "學生分布" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "題目分布" }));
  expect(onQuestions).toHaveBeenCalled();
});

it("marks only the dashboard on screen with its icon", () => {
  renderHero();
  expect(screen.getByRole("button", { name: "學生分布" }).querySelector("svg")).not.toBeNull();
  expect(screen.getByRole("button", { name: "題目分布" }).querySelector("svg")).toBeNull();
});

it("lists the small figures under the lead", () => {
  renderHero();
  for (const stat of stats) expect(screen.getByText(stat.label)).toBeInTheDocument();
  expect(screen.getByText("98")).toBeInTheDocument();
});

it("shows the chart and its legend", () => {
  renderHero();
  expect(screen.getByTestId("chart")).toBeInTheDocument();
  expect(screen.getByText("總分分布")).toBeInTheDocument();
  expect(screen.getByText("已及格")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "班平均" })).toBeInTheDocument();
});

it("marks itself busy while loading without placeholder shapes", () => {
  const { container } = renderHero({ loading: true });
  expect(screen.getByRole("region", { name: "班平均" })).toHaveAttribute("aria-busy", "true");
  expect(screen.queryByText("71")).toBeNull();
  expect(container.querySelector("span[aria-hidden='true']:empty")).toBeNull();
});

it("shows a count beside a legend entry when given", () => {
  renderHero({ legend: [{ grade: "low", label: "未滿 40%", count: "2 人" }, { grade: "high", label: "80% 以上" }] });
  expect(screen.getByText("未滿 40%").closest("li")).toHaveTextContent("未滿 40%2 人");
  expect(screen.getByText("80% 以上").closest("li")).toHaveTextContent(/^80% 以上$/);
});
