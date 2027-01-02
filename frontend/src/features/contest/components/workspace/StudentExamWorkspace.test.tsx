import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Routes, Route, Outlet, useLocation } from "react-router-dom";
import { StudentExamWorkspace } from "./StudentExamWorkspace";
import { useExamHandIn } from "./ExamHandIn";
vi.mock("./overview/useExamDetails", () => ({
  useExamDetails: () => ({ courseName: "計算機概論", announcements: [] }),
}));

const state = vi.hoisted(() => ({ timing: {} as Record<string, unknown>, examStatus: "in_progress", narrow:false, wide:false, end:vi.fn(async () => true) }));
vi.mock("../../contexts/ContestContext", () => ({ useContest: () => ({ contest:{ ...state.timing, id:"c", name:"程式設計練習", examStatus:state.examStatus, contestType:"coding", hasJoined:true } }) }));
vi.mock("./StudentExamSidebar", () => ({
  StudentExamSidebar: ({ tools, canLeave }: { tools?: React.ReactNode; canLeave: boolean }) => <nav aria-label="sidebar">{canLeave && <span>way back</span>}{tools}</nav>,
  StudentExamTool: ({ label, onClick }: { label: string; onClick: () => void }) => <button onClick={onClick}>{label}</button>,
  ExamClock: ({ variant }: { variant?: string }) => <time>clock {variant}</time>, StudentExamAction: () => <button onClick={useExamHandIn().open}>Hand in</button>,
}));
vi.mock("./ExamStandingsPanel", () => ({ ExamStandingsPanel: () => null }));
vi.mock("./ExamSettingsPanel", () => ({ ExamSettingsPanel: () => <p>settings body</p> }));
vi.mock("./StudentRailTools", () => ({ StudentRailTools: () => <div role="group" aria-label="rail tools" /> }));
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({showToast:vi.fn()}) }));
const base = "/classrooms/r/contest/c";
function Location() { return <output>{useLocation().pathname}</output>; }
function setup(path = base + "/solve", editor?: React.ReactNode) {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route element={<Outlet context={{onEndExam:state.end}} />}>
      <Route path="/classrooms/:classroomId/contest/:contestId/*" element={<StudentExamWorkspace><Location />{editor}</StudentExamWorkspace>} />
    </Route></Routes></MemoryRouter>);
}
beforeEach(() => {
  const values = new Map<string, string>();
  vi.mocked(localStorage.getItem).mockImplementation(key => values.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { values.set(key, value); });
  state.end.mockClear();
  state.timing = {};
  state.examStatus = "in_progress"; state.narrow = false; state.wide = false;
  vi.mocked(window.matchMedia).mockImplementation(query => ({matches:(query.includes("672px") && state.narrow) || (query.includes("1280px") && state.wide), addEventListener:vi.fn(), removeEventListener:vi.fn()} as unknown as MediaQueryList));
});
it("updates the sidebar at the wide breakpoint before any workspace action", () => {
  const wide = Object.assign(new EventTarget(), { matches: false });
  const matchMedia = vi.mocked(window.matchMedia).getMockImplementation()!;
  vi.mocked(window.matchMedia).mockImplementation(query =>
    query.includes("1280px") ? wide as MediaQueryList : matchMedia(query)
  );
  setup();
  expect(screen.getByRole("button", { name: "展開側欄" })).toBeVisible();
  wide.matches = true;
  act(() => { wide.dispatchEvent(new Event("change")); });
  expect(screen.getByRole("button", { name: "收合側欄" })).toBeVisible();
});
it("keeps the same answer editor when settings move between the rail and the phone sheet", async () => {
  const phone = Object.assign(new EventTarget(), { matches: false });
  const match = vi.mocked(window.matchMedia).getMockImplementation()!;
  vi.mocked(window.matchMedia).mockImplementation(query =>
    query.includes("672px") ? phone as MediaQueryList : match(query)
  );
  const resize = (narrow: boolean) => act(() => {
    phone.matches = narrow;
    phone.dispatchEvent(new Event("change"));
  });
  setup(base + "/solve", <textarea aria-label="作答" />);
  const answer = screen.getByRole("textbox", { name: "作答" });
  fireEvent.change(answer, { target: { value: "尚未提交" } });
  fireEvent.click(screen.getByRole("button", { name: "考試設定" }));
  expect(screen.getByRole("complementary", { name: "考試設定" })).toBeVisible();

  resize(true);
  expect(await screen.findByRole("dialog", { name: "考試設定" })).toBeVisible();
  expect(screen.queryByRole("complementary", { name: "考試設定" })).toBeNull();
  resize(false);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("complementary", { name: "考試設定" })).toBeVisible();
  expect(screen.getByRole("textbox", { name: "作答" })).toBe(answer);
  expect(answer).toHaveValue("尚未提交");
  expect(state.end).not.toHaveBeenCalled();
});

it("shares the desktop header between the exam name and sidebar toggle", () => {
  state.wide = true;
  setup();
  const toggle = screen.getByRole("button", { name: "收合側欄" });
  const title = screen.getByRole("heading", { name: "程式設計練習" });
  expect(toggle.parentElement).toContainElement(title);
  fireEvent.click(toggle);
  expect(title).not.toBeInTheDocument();
  expect(toggle).toHaveAccessibleName("展開側欄");
});
it("opens and closes a rail panel", () => {
  setup(); const info = screen.getByRole("button", {name:"說明"}); fireEvent.click(info);
  expect(screen.getByRole("complementary",{name:"說明"})).toBeVisible();
  fireEvent.click(info); expect(screen.queryByRole("complementary",{name:"說明"})).toBeNull();
});
it("in-progress attempt at contest root redirects to solve", async () => { setup(base); expect(await screen.findByText(base+"/solve")).toBeVisible(); });
it("locked attempt stays on overview", () => { state.examStatus = "locked"; setup(base); expect(screen.getByText(base)).toBeVisible(); });
it("rail item opens full-screen sheet on phones", () => {
  state.narrow=true; setup(); fireEvent.click(screen.getByRole("button", {name:"開啟選單"}));
  fireEvent.click(screen.getByRole("button", {name:"說明"})); expect(screen.getByRole("dialog", {name:"說明"})).toBeVisible();
});
it("coding hand-in falls back to ending the exam", async () => {
  setup(); fireEvent.click(screen.getByRole("button",{name:"Hand in"})); fireEvent.click(screen.getByRole("button",{name:"確定交卷"}));
  await waitFor(() => expect(state.end).toHaveBeenCalledOnce());
});
it("opening a rail panel folds the sidebar so the card keeps its width", () => {
  state.wide = true; setup();
  expect(screen.getByRole("button", {name:"收合側欄"})).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(screen.getByRole("button", {name:"說明"}));
  expect(screen.getByRole("button", {name:"展開側欄"})).toHaveAttribute("aria-expanded", "false");
});
it("off the solve route the page stands alone, without the sidebar or the rail", () => {
  state.examStatus = "submitted"; setup(base);
  expect(screen.getByText(base)).toBeVisible();
  expect(screen.queryByRole("navigation", {name:"sidebar"})).toBeNull();
  expect(screen.queryByRole("button", {name:"說明"})).toBeNull();
});
it("the report page stands alone too", () => {
  state.examStatus = "submitted"; setup(base + "/report");
  expect(screen.getByText(base + "/report")).toBeVisible();
  expect(screen.queryByRole("navigation", {name:"sidebar"})).toBeNull();
});
it("the solve route keeps the sidebar and the rail", () => {
  setup();
  expect(screen.getByRole("navigation", {name:"sidebar"})).toBeInTheDocument();
  expect(screen.getByRole("button", {name:"說明"})).toBeVisible();
});
it("gives the attempt no way back to the classroom, proctored or not", () => {
  setup();
  expect(screen.queryByText("way back")).toBeNull();
});
it("keeps the language, theme and help tools in the right rail under the panel buttons", () => {
  setup();
  const rail = document.querySelector('[data-exam-tour="rail"]') as HTMLElement;
  const tools = screen.getByRole("group", { name: "rail tools" });
  expect(rail).toContainElement(tools);
  expect(rail.firstElementChild).toBe(screen.getByRole("button", { name: "Hand in" }));
  expect(rail.lastElementChild).toBe(tools);
});
it("lets the student resize an opened rail panel", () => {
  setup(); fireEvent.click(screen.getByRole("button", {name:"說明"}));
  const handle = screen.getByRole("separator", { name: "調整面板寬度" });
  const before = Number(handle.getAttribute("aria-valuenow"));
  fireEvent.keyDown(handle, { key: "ArrowLeft" });
  expect(Number(handle.getAttribute("aria-valuenow"))).toBeGreaterThan(before);
});
it("opens the exam settings from the right rail, beside the other panels", () => {
  setup(); fireEvent.click(screen.getByRole("button", {name:"考試設定"}));
  expect(screen.getByRole("complementary",{name:"考試設定"})).toBeVisible();
  expect(screen.getByText("settings body")).toBeVisible();
});

it("leaves the editor at the server-adjusted personal deadline without waiting for a poll", async () => {
  state.timing = { individualDurationMinutes: 45, deadlineAt: new Date(Date.now() + 60180).toISOString(), serverTimeOffsetMs: 60000 };
  setup();
  expect(screen.getByText(base + "/solve")).toBeVisible();
  expect(await screen.findByText(base)).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "sidebar" })).toBeNull();
});

it("keeps an attempt without a confirmed deadline out of the editor", async () => {
  state.timing = { individualDurationMinutes: 45 };
  setup();
  expect(await screen.findByText(base)).toBeVisible();
});

it("routes an already submitted individual attempt from solve to the receipt", () => {
  state.examStatus = "submitted";
  state.timing = { individualDurationMinutes: 90 };
  setup();
  expect(screen.getByText(base + "/submitted")).toBeVisible();
});

it("waits for confirmation at the cutoff without redirecting ordinary overview visits", async () => {
  state.timing = { individualDurationMinutes: 45, deadlineAt: "2000-01-01T00:00:00Z" };
  const view = () => <MemoryRouter initialEntries={[base + "/solve"]}><Routes>
    <Route path="/classrooms/:classroomId/contest/:contestId/*"
      element={<StudentExamWorkspace><Location /></StudentExamWorkspace>} />
  </Routes></MemoryRouter>;
  const { rerender } = render(view());
  expect(await screen.findByText(base)).toBeVisible();
  state.examStatus = "submitted";
  rerender(view());
  expect(await screen.findByText(base + "/submitted")).toBeVisible();
});

it("offers the tour once on entry and offers it again for a new attempt", () => {
  state.timing = { startedAt: "2026-12-16T02:00:00Z" };
  const first = setup();
  const skip = screen.getByRole("button", { name: "precheck.tour.skip" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("precheck.tour.timing")).toBeVisible();
  fireEvent.click(skip);
  expect(screen.queryByText("precheck.tour.ask")).toBeNull();
  expect(screen.getByText(base + "/solve")).toBeVisible();
  first.unmount();
  const resumed = setup();
  expect(screen.queryByText("precheck.tour.ask")).toBeNull();
  resumed.unmount();
  state.timing = { startedAt: "2026-12-16T03:00:00Z" };
  setup();
  expect(screen.getByText("precheck.tour.ask")).toBeVisible();
});

it("never asks about a tour on the overview or while paused", () => {
  state.examStatus = "paused";
  state.timing = { startedAt: "2026-12-16T02:00:00Z" };
  const overview = setup(base);
  expect(screen.queryByText("precheck.tour.ask")).toBeNull();
  overview.unmount();
  setup();
  expect(screen.queryByText("precheck.tour.ask")).toBeNull();
});

it("makes room for the editor when switching between settings and questions", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "展開側欄" }));
  fireEvent.click(screen.getByRole("button", { name: "考試設定" }));
  expect(screen.getByRole("complementary", { name: "考試設定" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "展開側欄" }));
  expect(screen.getByRole("button", { name: "收合側欄" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.queryByRole("complementary", { name: "考試設定" })).toBeNull();
});
