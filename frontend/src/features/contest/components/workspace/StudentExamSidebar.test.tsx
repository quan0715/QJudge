import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { StudentExamSidebar } from "./StudentExamSidebar";
const open = vi.hoisted(() => vi.fn());
vi.mock("./ExamHandIn", () => ({ useExamHandIn: () => ({ open, available: true }) }));
vi.mock("./ExamMonitoringIndicator", () => ({ ExamMonitoringIndicator: () => null }));
vi.mock("../../contexts/ContestContext", () => ({ useContest: () => ({runtime:{refresh:vi.fn()}}) }));
vi.mock("../../contexts/useContestRuntimeNavigator", () => ({ useContestRuntimeNavigator: () => ({items: [], answeredIds:new Set()}) }));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, username: "Alice" } }) }));
vi.mock("@/features/auth/contexts/SettingsDialogContext", () => ({ useSettingsDialog: () => ({ open: vi.fn() }) }));
function sidebar(preview = false, onSolveRoute = true, qr = false, inDrawer = false) {
  const contest = { id:"x",name:"Exam", examStatus:"in_progress", hasJoined:true, attendanceCheckEnabled:qr } as ContestDetail;
  return <StudentExamSidebar contest={contest} canLeave={preview} preview={preview} onSolveRoute={onSolveRoute} onLeave={vi.fn()} onPrimary={vi.fn()} inDrawer={inDrawer} />;
}
it("hides the way back during a proctored attempt", () => { render(sidebar()); expect(screen.queryByText("返回課程")).toBeNull(); });
it("counts down in the expanded sidebar, leaving the tour's clock stop to the rail ring", () => {
  render(sidebar());
  expect(screen.getByRole("progressbar", { name: "剩餘時間" })).toBeVisible();
  expect(document.querySelector('[data-exam-tour="clock"]')).toBeNull();
});
it("hand-in action opens the hand-in dialog", () => { render(sidebar()); fireEvent.click(screen.getByRole("button", { name:"交卷" })); expect(open).toHaveBeenCalled(); });
it("shows the question list only on the solve route", () => {
  const view = render(sidebar()); expect(screen.getByText("studentWorkspace.questions")).toBeVisible();
  view.rerender(sidebar(false, false)); expect(screen.queryByText("studentWorkspace.questions")).toBeNull();
});
it("leaves the account to the rail on desktop, so the sidebar is only about the questions", () => {
  render(sidebar());
  expect(screen.queryByRole("button", {name:/Alice/})).toBeNull();
});
it("keeps the account with its QR entry in the phone drawer, which has no rail", () => {
  const openMenu = () => fireEvent.pointerDown(screen.getByRole("button", {name:/Alice/}), { button: 0, ctrlKey: false });
  const view = render(sidebar(false, true, false, true)); openMenu();
  expect(screen.queryByRole("menuitem", {name:"我的 QR"})).toBeNull();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  view.rerender(sidebar(false,true,true,true)); openMenu();
  expect(screen.getByRole("menuitem", {name:"我的 QR"})).toBeVisible();
});
it("preview offers its own way back", () => {
  render(sidebar(true)); expect(screen.getByRole("button", {name:"返回考試設定"})).toBeVisible();
});
