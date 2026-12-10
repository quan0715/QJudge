import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { EXAM_PREVIEW_DRAFT, EXAM_PREVIEW_LOCATION, EXAM_PREVIEW_NAVIGATE, EXAM_PREVIEW_READY } from "@/features/contest/components/preview/ExamPreviewDraftBridge";
import type { PreviewPage } from "./prepareModel";
import { StudentPreview } from "./StudentPreview";
import type { PublishDraft } from "./usePrepareSettings";

const draft = {
  name: "期中考", description: "帶計算機", rules: "- 禁止交談", startTime: "", endTime: "",
  attendanceCheckEnabled: false, attendancePhotoPolicy: "room", cheatDetectionEnabled: true, webcamRequired: true,
  allowMultipleJoins: false, scoreboardVisibleDuringContest: false, expandQuestionNumbers: false,
} as PublishDraft;

const renderPreview = (page: PreviewPage, { onPage = vi.fn(), contestType = "paper_exam", value = draft } = {}) =>
  render(
    <MemoryRouter initialEntries={["/classrooms/c1/contest/e/admin/publish"]}>
      <Routes>
        <Route path="/classrooms/:classroomId/contest/:contestId/admin/publish"
          element={<StudentPreview draft={value} contestType={contestType} page={page} onPage={onPage} />} />
      </Routes>
    </MemoryRouter>,
  );

const frame = () => screen.getByTitle(/^學生看到/) as HTMLIFrameElement;

it.each([
  ["home", "/classrooms/c1/contest/e/exam-preview/solve?page=overview"],
  ["enter", "/classrooms/c1/contest/e/exam-preview"],
  ["check", "/classrooms/c1/contest/e/exam-preview/precheck"],
  ["paper", "/classrooms/c1/contest/e/exam-preview/solve?page=questions"],
] as const)("frames the real student %s page", (page, path) => {
  renderPreview(page);
  expect(frame().getAttribute("src")).toBe(path);
});

const root = "/classrooms/c1/contest/e/exam-preview";
const fromFrame = (data: unknown) =>
  window.dispatchEvent(new MessageEvent("message", { data, origin: window.location.origin, source: frame().contentWindow }));

it("moves the one frame from its tabs, with a scoreboard only for coding exams", () => {
  const onPage = vi.fn();
  const view = renderPreview("home", { onPage });
  const post = vi.spyOn(frame().contentWindow!, "postMessage");
  expect(screen.getByRole("tab", { name: "考試首頁" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(screen.getByRole("tab", { name: "開考前檢查" }));
  expect(onPage).toHaveBeenCalledWith("check");
  expect(post).toHaveBeenCalledWith({ type: EXAM_PREVIEW_NAVIGATE, path: root + "/precheck" }, window.location.origin);
  expect(frame().getAttribute("src")).toBe(root + "/solve?page=overview");
  expect(screen.queryByRole("tab", { name: "排行榜" })).toBeNull();
  view.unmount();
  renderPreview("board", { contestType: "coding" });
  expect(frame().getAttribute("src")).toBe(root + "/solve?page=standings");
});

it("follows the student through the frame", () => {
  renderPreview("home");
  act(() => fromFrame({ type: EXAM_PREVIEW_LOCATION, path: root + "/precheck" }));
  expect(screen.getByRole("tab", { name: "開考前檢查" })).toHaveAttribute("aria-selected", "true");
  act(() => fromFrame({ type: EXAM_PREVIEW_LOCATION, path: root + "/solve?page=questions" }));
  expect(screen.getByRole("tab", { name: "作答" })).toHaveAttribute("aria-selected", "true");
});

it("sends the frame to the page a setting asks for without reloading it", () => {
  const view = renderPreview("home");
  const post = vi.spyOn(frame().contentWindow!, "postMessage");
  view.rerender(
    <MemoryRouter initialEntries={["/classrooms/c1/contest/e/admin/publish"]}>
      <Routes>
        <Route path="/classrooms/:classroomId/contest/:contestId/admin/publish"
          element={<StudentPreview draft={draft} contestType="paper_exam" page="enter" onPage={vi.fn()} />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(post).toHaveBeenCalledWith({ type: EXAM_PREVIEW_NAVIGATE, path: root }, window.location.origin);
  expect(frame().getAttribute("src")).toBe(root + "/solve?page=overview");
});

it("hands the unsaved settings to the frame when it is ready and on every change", () => {
  const view = renderPreview("home");
  const target = frame().contentWindow!;
  const post = vi.spyOn(target, "postMessage");
  window.dispatchEvent(new MessageEvent("message", { data: { type: EXAM_PREVIEW_READY }, origin: window.location.origin, source: target }));
  expect(post).toHaveBeenLastCalledWith({ type: EXAM_PREVIEW_DRAFT, draft }, window.location.origin);
  const renamed = { ...draft, name: "期末考" };
  view.rerender(
    <MemoryRouter initialEntries={["/classrooms/c1/contest/e/admin/publish"]}>
      <Routes>
        <Route path="/classrooms/:classroomId/contest/:contestId/admin/publish"
          element={<StudentPreview draft={renamed} contestType="paper_exam" page="home" onPage={vi.fn()} />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(post).toHaveBeenLastCalledWith({ type: EXAM_PREVIEW_DRAFT, draft: renamed }, window.location.origin);
});
