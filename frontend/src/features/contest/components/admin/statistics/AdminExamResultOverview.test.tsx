import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createContestResultDashboardMock } from "./contestResultDashboard.mock";
import AdminExamResultOverview from "./AdminExamResultOverview";

vi.mock("@/shared/ui/theme/ThemeContext", () => ({
  useTheme: () => ({ theme: "white" }),
}));

const chartProps = vi.hoisted(() => ({
  lollipop: vi.fn(),
}));

vi.mock("@carbon/charts-react", () => ({
  LollipopChart: (props: unknown) => {
    chartProps.lollipop(props);
    return <div data-testid="score-distribution-chart" />;
  },
}));

describe("AdminExamResultOverview", () => {
  it("renders score distribution with average score header", () => {
    const dashboard = createContestResultDashboardMock();

    render(
      <AdminExamResultOverview
        dashboard={dashboard}
        loading={false}
        error={null}
      />,
    );

    expect(screen.getByLabelText("考試結果總覽")).toBeInTheDocument();
    expect(screen.getByText("71.80 / 100.00")).toBeInTheDocument();
    expect(screen.getByText("分數分布")).toBeInTheDocument();
    expect(screen.getByTestId("score-distribution-chart")).toBeInTheDocument();
    expect(chartProps.lollipop).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          color: expect.objectContaining({
            scale: expect.objectContaining({
              "50-59%": "var(--cds-support-error)",
              "60-69%": "var(--cds-link-primary)",
            }),
          }),
        }),
      }),
    );
  });

  it("withholds stale scores while loading and renders them after loading", () => {
    const dashboard = createContestResultDashboardMock();
    const { rerender } = render(
      <AdminExamResultOverview dashboard={dashboard} loading error={null} />,
    );
    expect(screen.getByLabelText("考試結果總覽")).toBeInTheDocument();
    expect(screen.queryByText("71.80 / 100.00")).not.toBeInTheDocument();
    expect(screen.queryByTestId("score-distribution-chart")).not.toBeInTheDocument();

    rerender(<AdminExamResultOverview dashboard={dashboard} loading={false} error={null} />);
    expect(screen.getByText("71.80 / 100.00")).toBeInTheDocument();
    expect(screen.getByTestId("score-distribution-chart")).toBeInTheDocument();
  });

  it("renders score distribution for coding contests", () => {
    const dashboard = createContestResultDashboardMock("coding");
    dashboard.summary.averageScore = 150;
    dashboard.summary.maxTotalScore = 300;

    render(
      <AdminExamResultOverview
        dashboard={dashboard}
        loading={false}
        error={null}
      />,
    );

    expect(screen.getByText("分數分布")).toBeInTheDocument();
    expect(screen.getByText("150.00 / 300.00")).toBeInTheDocument();
    expect(screen.getByTestId("score-distribution-chart")).toBeInTheDocument();
  });
  it("says there are no scores instead of a zero average when nobody has a score", () => {
    const dashboard = createContestResultDashboardMock();
    dashboard.summary.averageScore = 0;
    dashboard.scoreDistribution = dashboard.scoreDistribution.map((bucket) => ({ ...bucket, count: 0 }));
    render(<AdminExamResultOverview ink dashboard={dashboard} loading={false} error={null} />);
    expect(screen.getByText("尚無分數資料")).toBeInTheDocument();
    expect(screen.queryByText("0.00")).not.toBeInTheDocument();
    expect(screen.queryByText("0-9%")).not.toBeInTheDocument();
  });
});
