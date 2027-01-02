import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreateContestModal from "./CreateContestModal";

const mocks = vi.hoisted(() => ({ createClassroomContest: vi.fn() }));

vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({
  createClassroomContest: mocks.createClassroomContest,
}));

function renderModal() {
  const onCreated = vi.fn();
  render(<CreateContestModal open onClose={vi.fn()} onCreated={onCreated} classroomId="room-1" />);
  return onCreated;
}

const option = (key: string) => screen.getByTestId("create-contest-" + key);
const action = (name: string) => screen.getByRole("button", { name });
const next = () => fireEvent.click(action("下一步"));
const back = () => fireEvent.click(action("返回"));
const title = () => screen.getByRole("textbox", { name: "考試名稱" });
const fill = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

const fixedSchedule = {
  start_time: new Date(2026, 11, 14, 13).toISOString(),
  end_time: new Date(2026, 11, 14, 14, 30).toISOString(),
};

function chooseCoding(mode: "sync" | "async") {
  fireEvent.click(option("type-coding"));
  next();
  fireEvent.click(option(mode));
}

describe("CreateContestModal", () => {
  afterEach(() => vi.useRealTimers());
  beforeEach(() => {
    // Only the clock is fixed, so the timing step's preset day and hour are known: 12:40 opens on 13:00 that day.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 14, 12, 40));
    mocks.createClassroomContest.mockReset();
    mocks.createClassroomContest.mockResolvedValue({ contestId: "contest-9" });
  });

  it("previews each format before asking for a schedule", () => {
    renderModal();
    expect(action("下一步")).toBeDisabled();
    expect(screen.queryByTestId("exam-workspace-preview")).toBeNull();
    expect(screen.queryByTestId("create-contest-sync")).toBeNull();
    fireEvent.click(option("type-exam"));
    const paper = screen.getByTestId("exam-workspace-preview");
    expect(paper).toBeVisible();
    expect(paper).toHaveTextContent("");
    fireEvent.click(option("type-coding"));
    expect(paper).not.toBeInTheDocument();
    expect(screen.getByTestId("exam-workspace-preview")).toBeVisible();
    next();
    expect(screen.getByRole("heading", { level: 3 })).toHaveFocus();
    expect(option("sync")).toBeVisible();
    expect(option("async")).toBeVisible();
    expect(action("下一步")).toBeDisabled();
    expect(mocks.createClassroomContest).not.toHaveBeenCalled();
  });

  it("reflects the current title, description and proctoring in the preview without creating an exam", () => {
    renderModal();
    chooseCoding("async");
    fireEvent.click(action("1 小時 30 分"));
    next();
    expect(screen.getByRole("heading", { level: 1 })).toContainElement(title());
    expect(title()).toHaveValue("");
    fill(title(), "第一次上機考");
    expect(title()).toHaveValue("第一次上機考");
    fireEvent.click(action("新增說明"));
    fill(screen.getByRole("textbox", { name: "說明（選填）" }), "請用 Python 作答");
    expect(screen.getByRole("textbox", { name: "說明（選填）" })).toHaveValue("請用 Python 作答");
    expect(screen.getByText("每人 90 分鐘")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("switch")).toBeChecked();
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(mocks.createClassroomContest).not.toHaveBeenCalled();
  });

  it("uses the only available schedule for a written exam and focuses its title", async () => {
    const onCreated = renderModal();
    fireEvent.click(option("type-exam"));
    next();
    expect(screen.queryByTestId("create-contest-async")).toBeNull();
    next();
    expect(screen.getByRole("heading", { level: 3, name: "考試資訊設定" })).toBeVisible();
    expect(screen.queryByText("草稿")).toBeNull();
    expect(title()).toHaveFocus();
    fill(title(), "  ");
    expect(action("button.create")).toBeDisabled();
    fill(title(), "Week 1 練習");
    expect(screen.getByRole("switch")).not.toBeChecked();
    fireEvent.click(action("button.create"));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("contest-9"));
    expect(mocks.createClassroomContest).toHaveBeenCalledWith("room-1", {
      name: "Week 1 練習",
      description: "",
      contest_type: "paper_exam",
      ...fixedSchedule,
      cheat_detection_enabled: false,
      results_published: false,
    });
  });

  it("preserves the draft but never applies flexible timing to a written exam", async () => {
    renderModal();
    chooseCoding("async");
    fireEvent.click(action("1 小時 30 分"));
    next();
    fill(title(), "期末考");
    fireEvent.click(action("新增說明"));
    fill(screen.getByRole("textbox", { name: "說明（選填）" }), " 請作答全部題目 ");
    fireEvent.click(screen.getByRole("switch"));
    back();
    expect(action("1 小時 30 分")).toHaveAttribute("aria-pressed", "true");
    back();
    fireEvent.click(option("type-exam"));
    next();
    next();
    expect(title()).toHaveValue("期末考");
    expect(screen.getByRole("switch")).toBeChecked();
    expect(mocks.createClassroomContest).not.toHaveBeenCalled();
    fireEvent.click(action("button.create"));
    await waitFor(() => expect(mocks.createClassroomContest).toHaveBeenCalledWith("room-1", {
      name: "期末考",
      description: "請作答全部題目",
      contest_type: "paper_exam",
      ...fixedSchedule,
      cheat_detection_enabled: true,
      results_published: false,
    }));
  });

  it("validates the flexible duration before the name step", async () => {
    renderModal();
    chooseCoding("async");
    fireEvent.click(action("自訂"));
    fill(screen.getByRole("spinbutton"), "0");
    expect(action("下一步")).toBeDisabled();
    fill(screen.getByRole("spinbutton"), "75");
    next();
    fill(title(), "複習考");
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(action("button.create"));
    await waitFor(() => expect(mocks.createClassroomContest).toHaveBeenCalledWith("room-1",
      expect.objectContaining({ contest_type: "coding", individual_duration_minutes: 75, cheat_detection_enabled: true })));
  });

  it("keeps fixed coding exams free of personal time limits, rejoin and QR settings", async () => {
    renderModal();
    chooseCoding("sync");
    next();
    fill(title(), "練習");
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(screen.queryByText("允許重新加入")).not.toBeInTheDocument();
    expect(screen.queryByText("QR 簽到簽退")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(action("button.create"));
    await waitFor(() => expect(mocks.createClassroomContest).toHaveBeenCalledWith("room-1", {
      ...fixedSchedule,
      name: "練習", description: "", contest_type: "coding", cheat_detection_enabled: true, results_published: false,
    }));
  });

  it.each(["paper", "sync", "async"] as const)("submits the %s schedule with the student's full time", async (mode) => {
    const created = renderModal();
    if (mode === "paper") {
      fireEvent.click(option("type-exam"));
      next();
    } else {
      chooseCoding(mode);
    }
    if (mode === "async") {
      fireEvent.click(action("30 分"));
    }
    expect(screen.queryByRole("grid")).toBeNull();
    const start = screen.getByRole("combobox", { name: mode === "async" ? "開放時間" : "開始時間" });
    expect(start).toHaveValue("13:00");
    next();
    fill(title(), "期末考");
    fireEvent.click(action("button.create"));
    await waitFor(() => expect(created).toHaveBeenCalled());
    const payload = mocks.createClassroomContest.mock.calls[0][1];
    expect(new Date(payload.start_time)).toEqual(new Date(2026, 11, 14, 13));
    expect((Date.parse(payload.end_time) - Date.parse(payload.start_time)) / 60000).toBe(mode === "async" ? 7 * 24 * 60 + 30 : 90);
    expect(payload.individual_duration_minutes).toBe(mode === "async" ? 30 : undefined);
  });

  it("preserves the name and submits a revised schedule after returning to the timing step", async () => {
    const created = renderModal();
    chooseCoding("sync");
    expect(screen.queryByRole("checkbox")).toBeNull();
    next();
    fill(title(), "資料結構");
    fireEvent.click(action("考試時間"));
    const start = screen.getByRole("combobox", { name: "開始時間" });
    fill(start, "15:00");
    fireEvent.blur(start);
    next();
    expect(screen.queryByRole("button", { name: "button.create" })).toBeNull();
    expect(await screen.findByRole("textbox", { name: "考試名稱" })).toHaveValue("資料結構");
    expect(screen.getByText(/15:00.*16:30/)).toBeVisible();
    fireEvent.click(action("button.create"));
    await waitFor(() => expect(created).toHaveBeenCalled());
    expect(mocks.createClassroomContest.mock.calls[0][1]).toMatchObject({
      start_time: new Date(2026, 11, 14, 15).toISOString(),
      end_time: new Date(2026, 11, 14, 16, 30).toISOString(),
    });
  });
});
