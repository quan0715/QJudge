import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { EXAM_PRESETS } from "@/features/contest/domain/examPublishConfig";
import PublishStep from "./PublishStep";

const { update, remove, warning, refresh } = vi.hoisted(() => ({
  update: vi.fn(),
  remove: vi.fn(),
  warning: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories", () => ({
  updateContest: update,
  deleteContest: remove,
}));
vi.mock("@/features/contest/hooks/useExamPublishWarning", () => ({
  useExamPublishWarning: () => warning,
}));
vi.mock("@/features/contest/contexts", () => ({
  useContest: () => ({ refreshContest: refresh }),
  useContestAdmin: () => ({ participants: [] }),
}));

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

const exam = {
  id: "e",
  name: "期中考",
  description: "",
  rules: "",
  status: "draft",
  contestType: "paper_exam",
  examQuestionsCount: 3,
  boundClassroomId: "c1",
  permissions: { canToggleStatus: true, canDeleteContest: true },
  startTime: "2026-05-01T01:00:00.000Z",
  endTime: "2026-05-02T01:00:00.000Z",
  attendanceCheckEnabled: false,
  attendancePhotoPolicy: "room",
  cheatDetectionEnabled: false,
  webcamRequired: false,
  allowMultipleJoins: false,
  scoreboardVisibleDuringContest: false,
  expandQuestionNumbers: false,
} as ContestDetail;

const renderPublish = (contest: ContestDetail = exam) =>
  render(
    <MemoryRouter initialEntries={["/classrooms/c1/contest/e/publish"]}>
      <Routes>
        <Route
          path="/classrooms/c1/contest/e/publish"
          element={<PublishStep contest={contest} contestId={contest.id} />}
        />
        <Route path="/classrooms/:id" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  warning.mockResolvedValue(undefined);
  update.mockResolvedValue({});
  remove.mockResolvedValue(undefined);
});

it("publishes a scheduled draft after checking its paper", async () => {
  renderPublish();
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.steps.publish" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "published" }));
  expect(warning).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledOnce();
});

it("keeps publication blocked while a paper warning awaits confirmation", async () => {
  warning.mockResolvedValue("Missing answer");
  renderPublish();
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.steps.publish" }));
  expect(await screen.findByText("Missing answer")).toBeVisible();
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "button.cancel" }));
  expect(update).not.toHaveBeenCalled();
});

it("returns a published exam to draft only after confirmation", async () => {
  renderPublish({ ...exam, status: "published" });
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.publish.retract" }));
  expect(await screen.findByRole("dialog")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.publish.retract" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "draft" }));
});

it("applies a scenario preset and updates the live student journey preview", async () => {
  renderPublish();
  expect(screen.queryByText("考前防作弊環境檢查")).toBeNull();

  fireEvent.click(
    screen.getByRole("button", { name: /examWorkspace\.publish\.presets\.proctored\.title/ }),
  );

  await waitFor(() => expect(update).toHaveBeenCalledWith("e", EXAM_PRESETS.proctored));
  expect(screen.getByText("考前防作弊環境檢查")).toBeInTheDocument();
  expect(screen.getByText("檢查全螢幕、螢幕分享與 Webcam 鏡頭")).toBeInTheDocument();
});

it("supports click-to-edit on exam name and quick duration chips", async () => {
  renderPublish();
  fireEvent.click(screen.getByRole("button", { name: "考試名稱" }));
  const input = screen.getByRole("textbox", { name: "考試名稱" });
  fireEvent.change(input, { target: { value: "期末考試" } });
  expect(screen.getAllByText("期末考試").length).toBeGreaterThan(0);
  fireEvent.blur(input);

  fireEvent.click(screen.getAllByRole("button", { name: /分鐘/ })[0]!);
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith(
      "e",
      expect.objectContaining({
        startTime: "2026-05-01T01:00:00.000Z",
        endTime: "2026-05-01T01:50:00.000Z",
      }),
    ),
  );
});

it("confirms and deletes the exam from the bottom danger row", async () => {
  renderPublish();
  fireEvent.click(screen.getByRole("button", { name: "button.delete" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("settings.confirmDelete");
  const buttons = screen.getAllByRole("button", { name: "button.delete" });
  fireEvent.click(buttons[buttons.length - 1]!);
  await waitFor(() => expect(remove).toHaveBeenCalledWith("e"));
  await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms/c1"));
});
