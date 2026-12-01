import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { getExamDashboardSummary, getExamDashboardQuestionDetail } from "@/infrastructure/api/repositories/exam.repository";
import { useContestResultDashboard } from "./useContestResultDashboard";
import { createContestResultDashboardMock } from "./contestResultDashboard.mock";
import AdminQuestionStatsGallery from "./AdminQuestionStatsGallery";

vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({
  getExamDashboardSummary: vi.fn(),
  getExamDashboardQuestionDetail: vi.fn(),
}));

describe("AdminQuestionStatsGallery", () => {
  it("reloads details for the open question after its dashboard refreshes", async () => {
    vi.mocked(getExamDashboardSummary).mockResolvedValue({
      contest: {
        id: "paper", name: "Exam", course: "", contest_type: "paper_exam",
        participant_count: 1, completed_count: 1, results_published: false,
      },
      summary: { average_score: 1, median_score: 1, max_total_score: 2 },
      score_distribution: [],
      questions: [{
        question_id: "q1", title: "Essay question", order: 0, kind: "essay", max_score: 2,
        answer_count: 1, missing_count: 0, average_score: 1, score_rate: 50,
        zero_rate: 0, full_rate: 0, status: "stable",
      }],
    });
    const detail = { question_id: "q1", kind: "essay", responses: [] };
    vi.mocked(getExamDashboardQuestionDetail)
      .mockResolvedValueOnce({ ...detail, score_bands: [{ label: "Original distribution", count: 1 }] })
      .mockResolvedValueOnce({ ...detail, score_bands: [{ label: "Updated distribution", count: 1 }] });

    function Dashboard({ refresh }: { refresh: number }) {
      const { data, ...state } = useContestResultDashboard({ id: "paper" } as ContestDetail, refresh);
      return <AdminQuestionStatsGallery contestType="paper_exam" dashboard={data} {...state} />;
    }

    const { rerender } = render(<Dashboard refresh={0} />);
    await userEvent.click((await screen.findByText("Essay question")).closest("button")!);
    const drawer = screen.getByRole("dialog");
    expect(await within(drawer).findByText("Original distribution")).toBeInTheDocument();
    rerender(<Dashboard refresh={1} />);
    expect(await within(drawer).findByText("Updated distribution")).toBeInTheDocument();
    expect(getExamDashboardQuestionDetail).toHaveBeenCalledTimes(2);
  });

  it("uses canonical labels when searching and opening grouped question statistics", async () => {
    const dashboard = createContestResultDashboardMock();
    dashboard.questions = [{ ...dashboard.questions[0], order: 10, questionLabel: "5(b)" }];
    render(
      <AdminQuestionStatsGallery
        contestType="paper_exam"
        dashboard={dashboard}
        loading={false}
        error={null}
        loadQuestionDetail={vi.fn().mockResolvedValue(undefined)}
        detailLoadingIds={{}}
        detailErrors={{}}
      />,
    );

    await userEvent.type(screen.getByRole("searchbox", { name: "搜尋題目" }), "5(b)");
    await userEvent.click(screen.getByText(dashboard.questions[0].title).closest("button")!);
    const drawer = screen.getByRole("dialog", { name: "5(b). 作答數據" });
    expect(within(drawer).getByRole("heading", { level: 3 })).toHaveTextContent("5(b). ·");
    expect(within(drawer).getByRole("heading", { level: 3 })).not.toHaveTextContent("Q");
  });

  it("renders question answer data cards from the result dashboard", async () => {
    const loadQuestionDetail = vi.fn();
    const dashboard = createContestResultDashboardMock();

    render(
      <AdminQuestionStatsGallery
        contestType="paper_exam"
        dashboard={dashboard}
        loading={false}
        error={null}
        loadQuestionDetail={loadQuestionDetail}
        detailLoadingIds={{}}
        detailErrors={{}}
      />,
    );

    expect(screen.getByLabelText("各題作答數據")).toBeInTheDocument();
    expect(screen.getByText("8 題")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "關注數據" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "得分率" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("申論：程序與執行緒差異")).toBeInTheDocument();
    expect(
      screen.getByRole("searchbox", { name: "搜尋題目" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "篩選題型" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("得分率").length).toBeGreaterThan(0);
    expect(screen.getAllByText("47 人作答").length).toBeGreaterThan(0);

    await userEvent.click(screen.getByRole("button", { name: "未作答率" }));

    expect(screen.getByRole("button", { name: "未作答率" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getAllByText("未作答率").length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("progressbar", { name: "未作答率" }).length,
    ).toBeGreaterThan(0);

    await userEvent.type(
      screen.getByRole("searchbox", { name: "搜尋題目" }),
      "4.",
    );

    expect(screen.getByText("簡答：演算法複雜度說明")).toBeInTheDocument();
    expect(
      screen.queryByText("申論：程序與執行緒差異"),
    ).not.toBeInTheDocument();

    await userEvent.clear(screen.getByRole("searchbox", { name: "搜尋題目" }));
    await userEvent.click(
      screen.getByText("申論：程序與執行緒差異").closest("button")!,
    );

    expect(
      screen.getByRole("dialog", { name: "3. 作答數據" }),
    ).toBeInTheDocument();
    expect(screen.getByText("批改進度")).toBeInTheDocument();
    expect(screen.getByText("29 / 47")).toBeInTheDocument();
    expect(loadQuestionDetail).toHaveBeenCalledWith("q2");

    await userEvent.click(
      screen.getByRole("button", { name: "關閉題目作答數據" }),
    );

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "3. 作答數據" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("shows objective distributions and closes the drawer with Escape", async () => {
    const loadQuestionDetail = vi.fn().mockResolvedValue(undefined);
    render(
      <AdminQuestionStatsGallery
        contestType="paper_exam"
        dashboard={createContestResultDashboardMock()}
        loading={false}
        error={null}
        loadQuestionDetail={loadQuestionDetail}
        detailLoadingIds={{}}
        detailErrors={{}}
      />,
    );

    await userEvent.click(screen.getByText("基礎語法與觀念檢核").closest("button")!);
    const drawer = screen.getByRole("dialog", { name: "2. 作答數據" });
    expect(within(drawer).getByText("選項分布")).toBeInTheDocument();
    expect(within(drawer).getByText("分數分布")).toBeInTheDocument();
    expect(loadQuestionDetail).toHaveBeenCalledWith("q1");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("orders question cards by score rate", () => {
    const dashboard = createContestResultDashboardMock();
    dashboard.questions = dashboard.questions.slice(0, 2);
    render(
      <AdminQuestionStatsGallery
        contestType="paper_exam"
        dashboard={dashboard}
        loading={false}
        error={null}
        loadQuestionDetail={vi.fn()}
        detailLoadingIds={{}}
        detailErrors={{}}
      />,
    );
    const cards = screen.getAllByRole("button").filter((button) =>
      dashboard.questions.some((question) => button.textContent?.includes(question.title)),
    );
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent("申論：程序與執行緒差異");
    expect(cards[1]).toHaveTextContent("基礎語法與觀念檢核");
  });

  it("does not render for coding contests", () => {
    const { container } = render(
      <AdminQuestionStatsGallery
        contestType="coding"
        dashboard={null}
        loading={false}
        error={null}
        loadQuestionDetail={vi.fn()}
        detailLoadingIds={{}}
        detailErrors={{}}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
