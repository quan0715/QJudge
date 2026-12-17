import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import ContestExportDialog from "./ContestExportDialog";

const translations = vi.fn();
const downloadContestFileMock = vi.fn();
const downloadExamPaperFileMock = vi.fn();
const exportContestResultsMock = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: {
    type: "3rdParty",
    init: () => {},
  },
}));

vi.mock("@/infrastructure/api/repositories", () => ({
  getContestTranslations: (...args: unknown[]) => translations(...args),
  downloadContestFile: (...args: unknown[]) => downloadContestFileMock(...args),
  downloadExamPaperFile: (...args: unknown[]) => downloadExamPaperFileMock(...args),
}));

vi.mock("@/infrastructure/api/repositories/contestExports.repository", () => ({
  exportContestResults: (...args: unknown[]) => exportContestResultsMock(...args),
}));

const buildContest = (overrides: Partial<ContestDetail> = {}): ContestDetail => ({
  id: "contest-1",
  name: "OS Exam",
  description: "desc",
  startTime: "2026-01-01T10:00:00Z",
  endTime: "2026-01-01T12:00:00Z",
  status: "draft",
  hasJoined: false,
  canParticipate: false,
  contestType: "coding",
  cheatDetectionEnabled: false,
  scoreboardVisibleDuringContest: false,
  allowMultipleJoins: false,
  resultsPublished: false,
  permissions: {
    canSwitchView: true,
    canEditContest: true,
    canToggleStatus: true,
    canPublishProblems: true,
    canViewAllSubmissions: true,
    canViewFullScoreboard: true,
    canManageClarifications: true,
  },
  problems: [
    {
      id: "cp-1",
      problemId: "p-1",
      label: "A",
      title: "Two Sum",
      score: 100,
      order: 0,
    },
  ],
  ...overrides,
});

describe("ContestExportDialog", () => {
  beforeEach(() => {
    translations.mockReset().mockResolvedValue({ questions: [] });
    downloadContestFileMock.mockReset();
    downloadExamPaperFileMock.mockReset();
    exportContestResultsMock.mockReset();
    downloadContestFileMock.mockResolvedValue(new Blob(["x"], { type: "text/plain" }));
    downloadExamPaperFileMock.mockResolvedValue(undefined);
    exportContestResultsMock.mockResolvedValue(undefined);
    Object.defineProperty(window.URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(() => "blob:mock"),
    });
    Object.defineProperty(window.URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
  });

  it("downloads the student PDF without extra settings", async () => {
    downloadContestFileMock.mockResolvedValue(new Blob());
    render(<ContestExportDialog open onClose={vi.fn()} contest={buildContest()} contestId="contest-1" />);
    fireEvent.click(screen.getByLabelText("PDF — 學生試卷"));
    expect(screen.queryByText("download.settings")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "匯出" }));
    await waitFor(() => expect(downloadContestFileMock).toHaveBeenCalledWith("contest-1", "pdf"));
  });

  it("offers the rules translation even when the questions already use that language", async () => {
    translations.mockResolvedValueOnce({ questions: [{ source_language: "en", fields: { title: "A" }, versions: [] }] })
      .mockResolvedValueOnce({ questions: [{ source_language: "zh-TW", fields: { rules: "規則" },
        versions: [{ language: "en", stale_fields: [] }] }] });
    render(<ContestExportDialog open onClose={vi.fn()} contest={buildContest()} contestId="contest-1" />);
    fireEvent.click(screen.getByLabelText("PDF — 學生試卷"));
    expect(await screen.findByLabelText("English")).toBeEnabled();
  });

  it("enables only complete, current translations", async () => {
    const question = { source_language: "zh-TW", fields: { title: "題" } };
    const en = { language: "en", stale_fields: [] };
    const ja = { language: "ja", stale_fields: [] };
    translations.mockResolvedValue({ questions: [
      { ...question, versions: [en, ja] },
      { ...question, versions: [en, { ...ja, stale_fields: ["title"] }] },
    ] });
    render(<ContestExportDialog open onClose={vi.fn()} contest={buildContest()} contestId="contest-1" />);
    fireEvent.click(screen.getByLabelText("PDF — 學生試卷"));
    expect(await screen.findByLabelText("原文")).toBeChecked();
    expect(screen.getByLabelText(/日本語/)).toBeDisabled();
    fireEvent.click(screen.getByLabelText("English"));
    fireEvent.click(screen.getByRole("button", { name: "匯出" }));
    await waitFor(() => expect(downloadContestFileMock).toHaveBeenCalledWith(
      "contest-1", "pdf", "en", 1, "normal", "en"
    ));
  });

  it("exports markdown when markdown target is selected", async () => {
    render(
      <ContestExportDialog
        open
        onClose={vi.fn()}
        contest={buildContest()}
        contestId="contest-1"
      />
    );

    fireEvent.click(screen.getByLabelText("Markdown — 題目匯出為 Markdown 檔案"));
    fireEvent.click(screen.getByRole("button", { name: "匯出" }));

    await waitFor(() => {
      expect(downloadContestFileMock).toHaveBeenCalledWith(
        "contest-1",
        "markdown",
        "zh-TW"
      );
    });
  });

  it("requires selecting export target before showing settings and enabling export", () => {
    render(
      <ContestExportDialog
        open
        onClose={vi.fn()}
        contest={buildContest()}
        contestId="contest-1"
      />
    );

    expect(screen.queryByText("download.settings")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "匯出" })).toBeDisabled();

    fireEvent.click(screen.getByLabelText("Markdown — 題目匯出為 Markdown 檔案"));

    expect(screen.getByText("download.settings")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "匯出" })).not.toBeDisabled();
  });

  it("shows language and includeAnswerArea only for exam-question target", async () => {
    render(
      <ContestExportDialog
        open
        onClose={vi.fn()}
        contest={buildContest({ contestType: "paper_exam", cheatDetectionEnabled: true, problems: [] })}
        contestId="contest-1"
      />
    );

    await screen.findByLabelText("題目卷 — 僅包含題目與選項");
    fireEvent.click(screen.getByLabelText("題目卷 — 僅包含題目與選項"));

    expect(screen.getByText("download.language")).toBeInTheDocument();
    expect(screen.getByLabelText("download.includeAnswerArea")).toBeInTheDocument();
  });

  it("hides includeAnswerArea for exam-answer target", async () => {
    render(
      <ContestExportDialog
        open
        onClose={vi.fn()}
        contest={buildContest({ contestType: "paper_exam", cheatDetectionEnabled: true, problems: [] })}
        contestId="contest-1"
      />
    );

    await screen.findByLabelText("答案卷 — 包含題目、選項與正確答案");
    fireEvent.click(screen.getByLabelText("答案卷 — 包含題目、選項與正確答案"));

    expect(screen.getByText("download.language")).toBeInTheDocument();
    expect(screen.queryByLabelText("download.includeAnswerArea")).not.toBeInTheDocument();
  });

  it("exports answer pdf when answer target is selected", async () => {
    render(
      <ContestExportDialog
        open
        onClose={vi.fn()}
        contest={buildContest({ contestType: "paper_exam", cheatDetectionEnabled: true, problems: [] })}
        contestId="contest-1"
      />
    );

    await screen.findByLabelText("答案卷 — 包含題目、選項與正確答案");
    fireEvent.click(screen.getByLabelText("答案卷 — 包含題目、選項與正確答案"));
    fireEvent.click(screen.getByRole("button", { name: "匯出" }));

    await waitFor(() => {
      expect(downloadExamPaperFileMock).toHaveBeenCalledWith(
        "contest-1",
        "answer",
        "zh-TW",
        1,
        false
      );
    });
  });

  it("exports a question PDF without an answer area by default", async () => {
    render(
      <ContestExportDialog
        open
        onClose={vi.fn()}
        contest={buildContest({ contestType: "paper_exam", problems: [] })}
        contestId="contest-1"
      />
    );

    fireEvent.click(screen.getByLabelText("題目卷 — 僅包含題目與選項"));
    expect(screen.getByLabelText("download.includeAnswerArea")).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "匯出" }));

    await waitFor(() => {
      expect(downloadExamPaperFileMock).toHaveBeenCalledWith(
        "contest-1",
        "question",
        "zh-TW",
        1,
        false
      );
    });
  });

  it("still exports backend exam paper when local question list is empty", async () => {
    render(
      <ContestExportDialog
        open
        onClose={vi.fn()}
        contest={buildContest({ contestType: "paper_exam", cheatDetectionEnabled: true, problems: [] })}
        contestId="contest-1"
      />
    );

    await screen.findByLabelText("答案卷 — 包含題目、選項與正確答案");
    fireEvent.click(screen.getByLabelText("答案卷 — 包含題目、選項與正確答案"));
    fireEvent.click(screen.getByRole("button", { name: "匯出" }));

    await waitFor(() => {
      expect(downloadExamPaperFileMock).toHaveBeenCalledWith(
        "contest-1",
        "answer",
        "zh-TW",
        1,
        false
      );
    });
  });

  it("shows loading animation while exporting", async () => {
    const onClose = vi.fn();
    let resolveDownload: ((value: Blob) => void) | null = null;
    downloadContestFileMock.mockImplementation(
      () =>
        new Promise<Blob>((resolve) => {
          resolveDownload = resolve;
        })
    );

    render(
      <ContestExportDialog
        open
        onClose={onClose}
        contest={buildContest()}
        contestId="contest-1"
      />
    );

    fireEvent.click(screen.getByLabelText("Markdown — 題目匯出為 Markdown 檔案"));
    fireEvent.click(screen.getByRole("button", { name: "匯出" }));

    expect(screen.getByText("匯出中...")).toBeInTheDocument();
    expect(screen.getByText("正在匯出 Markdown...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "取消" })).toBeDisabled();

    resolveDownload?.(new Blob(["ok"], { type: "text/markdown" }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("exports results CSV when results target is selected without showing format settings", async () => {
    const onClose = vi.fn();
    render(
      <ContestExportDialog
        open
        onClose={onClose}
        contest={buildContest({ contestType: "paper_exam", problems: [] })}
        contestId="contest-1"
      />
    );

    fireEvent.click(screen.getByLabelText("成績總表（CSV） — 匯出所有考生的成績紀錄"));
    expect(screen.queryByText("download.settings")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "匯出" }));

    await waitFor(() => {
      expect(exportContestResultsMock).toHaveBeenCalledWith("contest-1");
      expect(onClose).toHaveBeenCalled();
    });
  });
});
