import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ContestDetail, ExamPaper, ExamQuestion } from "@/core/entities/contest.entity";
import type { PreviewPage } from "./prepareModel";
import { StudentPreview } from "./StudentPreview";
import type { PublishDraft } from "./usePrepareSettings";

const draft: PublishDraft = {
  name: "期中考", description: "帶計算機", rules: "- 禁止交談", startTime: "", endTime: "",
  attendanceCheckEnabled: false, attendancePhotoPolicy: "room", cheatDetectionEnabled: true, webcamRequired: true,
  allowMultipleJoins: false, scoreboardVisibleDuringContest: false, expandQuestionNumbers: false,
} as PublishDraft;

const question = (id: string, order: number, groupId: string | null, prompt: string) =>
  ({ id, order, groupId, prompt, questionType: "short_answer", score: 5 }) as unknown as ExamQuestion;
const paper = { questions: [question("a", 0, "g", "第一小題"), question("b", 1, "g", "第二小題"), question("c", 2, null, "**粗體**題")], groups: [], sections: [], blocks: [] } as unknown as ExamPaper;
const contest = { id: "e", contestType: "paper_exam", problems: [] } as unknown as ContestDetail;

const renderPreview = (page: PreviewPage, overrides: Partial<PublishDraft> = {}, onPage = vi.fn()) =>
  render(<StudentPreview draft={{ ...draft, ...overrides }} contest={contest} paper={paper} page={page} onPage={onPage} flash={null} />);

const frame = () => screen.getByTestId("student-frame");

it("shows the exam's home page as students see it, from the unsaved draft", () => {
  renderPreview("home");
  expect(within(frame()).getByRole("heading", { name: "期中考" })).toBeInTheDocument();
  expect(within(frame()).getByText("帶計算機")).toBeInTheDocument();
  expect(within(frame()).getByRole("listitem")).toHaveTextContent("禁止交談");
  expect(within(frame()).getByText("尚未公布")).toBeInTheDocument();
});

it("lists the checks anti-cheat asks for, with or without the webcam", () => {
  const view = renderPreview("check");
  expect(within(frame()).getByText(/螢幕畫面、Webcam/)).toBeInTheDocument();
  expect(within(frame()).getByText(/斷線後需等老師解鎖/)).toBeInTheDocument();
  view.unmount();
  renderPreview("check", { webcamRequired: false, allowMultipleJoins: true });
  expect(within(frame()).queryByText(/Webcam/)).toBeNull();
  expect(within(frame()).getByText(/斷線後可以直接重新進入/)).toBeInTheDocument();
});

it("says what students skip when a setting is off", () => {
  const view = renderPreview("check", { cheatDetectionEnabled: false, webcamRequired: false });
  expect(within(frame()).getByText("這場考試不用開考前檢查")).toBeInTheDocument();
  view.unmount();
  const again = renderPreview("attend");
  expect(within(frame()).getByText("這場考試不用簽到，學生不會看到這一頁")).toBeInTheDocument();
  again.unmount();
  renderPreview("board");
  expect(within(frame()).getByText("考試期間學生看不到排行榜")).toBeInTheDocument();
});

it("shows the photos check-in asks for", () => {
  renderPreview("attend", { attendanceCheckEnabled: true, attendancePhotoPolicy: "room_and_selfie" });
  expect(within(frame()).getByText("後鏡頭：考場")).toBeInTheDocument();
  expect(within(frame()).getByText("前鏡頭：自拍")).toBeInTheDocument();
});

it("numbers the paper the way the setting says", () => {
  const view = renderPreview("paper");
  expect(within(frame()).getAllByTestId("preview-number").map((n) => n.textContent)).toEqual(["1(a).", "1(b).", "2."]);
  expect(within(frame()).getByText(/粗體\s*題/)).toBeInTheDocument();
  view.unmount();
  renderPreview("paper", { expandQuestionNumbers: true });
  expect(within(frame()).getAllByTestId("preview-number").map((n) => n.textContent)).toEqual(["1.", "2.", "3."]);
});

it("switches pages from its tabs and keeps the frame out of reach", () => {
  const onPage = vi.fn();
  renderPreview("home", {}, onPage);
  fireEvent.click(screen.getByRole("tab", { name: "簽到" }));
  expect(onPage).toHaveBeenCalledWith("attend");
  expect(screen.getByRole("tab", { name: "考試首頁" })).toHaveAttribute("aria-selected", "true");
  expect(frame()).toHaveAttribute("inert");
});
