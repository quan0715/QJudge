import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { toLocalDateTimeInput } from "@/features/contest/domain/examPublishConfig";
import { ExamEditGuard } from "../../ExamEditGuard";
import { ExamSettingsView } from "./ExamSettingsView";
import type { SettingFocus } from "./prepareModel";
import type { PrepareSettings, PublishDraft } from "./usePrepareSettings";

const local = (hour: number, minute: number) => new Date(2026, 9, 27, hour, minute).toISOString();

const baseDraft: PublishDraft = {
  name: "期中考", description: "", rules: "", startTime: local(13, 20), endTime: local(16, 20),
  attendanceCheckEnabled: false, attendancePhotoPolicy: "room", cheatDetectionEnabled: true, webcamRequired: true,
  allowMultipleJoins: false, scoreboardVisibleDuringContest: false, expandQuestionNumbers: false,
} as PublishDraft;

function fakeSettings(overrides: Partial<PublishDraft> = {}) {
  const draft = { ...baseDraft, ...overrides };
  return {
    draft,
    startInput: toLocalDateTimeInput(draft.startTime),
    endInput: toLocalDateTimeInput(draft.endTime),
    updateField: vi.fn(),
    changeSchedule: vi.fn(),
    applyQuickDuration: vi.fn().mockResolvedValue(undefined),
    toggleCheatDetection: vi.fn(),
  } as unknown as PrepareSettings;
}

const contest = { id: "e", contestType: "paper_exam", problems: [] } as unknown as ContestDetail;

function Harness({ settings, initial = null, onFocus }: { settings: PrepareSettings; initial?: SettingFocus | null; onFocus?: (focus: SettingFocus | null) => void }) {
  const [focus, setFocus] = useState<SettingFocus | null>(initial);
  return (
    <MemoryRouter initialEntries={["/classrooms/c1/contest/e/admin/publish"]}>
      <Routes>
        <Route path="/classrooms/:classroomId/contest/:contestId/admin/publish" element={
          <ExamSettingsView contest={contest} settings={settings} focus={focus}
            onFocus={(next) => { setFocus(next); onFocus?.(next); }} />
        } />
      </Routes>
    </MemoryRouter>
  );
}

const group = (name: string) => screen.getByRole("region", { name });

it("puts what students read above the time, and the time above the room", () => {
  render(<Harness settings={fakeSettings()} />);
  expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["學生須知", "時段", "作答環境"]);
});

it("edits each setting in place, with its value shown only once", () => {
  const settings = fakeSettings({ rules: "- 禁止交談", attendanceCheckEnabled: true });
  render(<Harness settings={settings} />);
  expect(screen.getByRole("textbox", { name: "考試名稱" })).toHaveValue("期中考");
  expect(screen.queryByText("期中考")).toBeNull();
  expect(screen.queryByText("1 行")).toBeNull();
  expect(screen.getByRole("radiogroup", { name: "簽到佐證照片" })).toBeVisible();
  expect(screen.getByRole("radiogroup", { name: "題號" })).toBeVisible();
});

it("keeps the long rules folded to their first line until the teacher opens them", () => {
  const onFocus = vi.fn();
  render(<Harness settings={fakeSettings({ rules: "- 禁止交談\n- 關手機" })} onFocus={onFocus} />);
  const fold = screen.getByRole("button", { name: /^考試規則/ });
  expect(fold).toHaveAttribute("aria-expanded", "false");
  expect(fold).toHaveTextContent("- 禁止交談");
  expect(screen.queryByRole("textbox", { name: "考試規則" })).toBeNull();
  fireEvent.click(fold);
  expect(onFocus).toHaveBeenLastCalledWith("rules");
  expect(screen.getByRole("textbox", { name: "考試規則" })).toHaveValue("- 禁止交談\n- 關手機");
  fireEvent.click(screen.getByRole("button", { name: /^考試規則/ }));
  expect(screen.queryByRole("textbox", { name: "考試規則" })).toBeNull();
});

it("opens the calendar for the endpoint the teacher picks", () => {
  const onFocus = vi.fn();
  render(<Harness settings={fakeSettings({ startTime: "", endTime: "" })} onFocus={onFocus} />);
  expect(within(group("時段")).getAllByText("未設定")).toHaveLength(2);
  expect(screen.queryByRole("grid")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^結束時間/ }));
  expect(onFocus).toHaveBeenLastCalledWith("schedule");
  expect(screen.getByRole("grid", { name: "結束時間" })).toBeVisible();
  fireEvent.focus(screen.getByRole("textbox", { name: "考試說明" }));
  expect(onFocus).toHaveBeenLastCalledWith("description");
  expect(screen.queryByRole("grid")).toBeNull();
});

it("says an unset window is unset and picks its days and times in place", () => {
  const settings = fakeSettings({ startTime: "", endTime: "" });
  render(<Harness settings={settings} initial="schedule" />);
  expect(screen.queryByText(/\?\?/)).toBeNull();
  expect(screen.queryByLabelText("開始時間", { selector: "input" })).toBeNull();
  const today = new Date();
  const day = (n: number) => `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
  fireEvent.click(within(screen.getByRole("grid", { name: "開始時間" })).getByRole("button", { name: new RegExp(`${today.getMonth() + 1}月15日`) }));
  expect(settings.changeSchedule).toHaveBeenLastCalledWith("startTime", day(15) + "T09:00");
  fireEvent.click(screen.getByRole("button", { name: /^結束時間/ }));
  expect(screen.getByRole("grid", { name: "結束時間" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "90 分鐘" }));
  expect(settings.applyQuickDuration).toHaveBeenCalledWith(90);
});

it("changes the hour and minute of the endpoint being edited", () => {
  const settings = fakeSettings();
  render(<Harness settings={settings} initial="schedule" />);
  expect(screen.getByRole("button", { name: /^開始時間/ })).toHaveAttribute("aria-pressed", "true");
  fireEvent.change(screen.getByLabelText("開始時間：時"), { target: { value: "14" } });
  expect(settings.changeSchedule).toHaveBeenLastCalledWith("startTime", "2026-10-27T14:20");
  fireEvent.click(screen.getByRole("button", { name: /^結束時間/ }));
  fireEvent.change(screen.getByLabelText("結束時間：分"), { target: { value: "45" } });
  expect(settings.changeSchedule).toHaveBeenLastCalledWith("endTime", "2026-10-27T16:45");
  fireEvent.click(within(screen.getByRole("grid", { name: "結束時間" })).getByRole("button", { name: /10月28日/ }));
  expect(settings.changeSchedule).toHaveBeenLastCalledWith("endTime", "2026-10-28T16:20");
});

it("marks an end before the start on the end", () => {
  render(<Harness settings={fakeSettings({ startTime: local(16, 20), endTime: local(13, 20) })} initial="schedule" />);
  expect(screen.getByRole("button", { name: /^結束時間/ })).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText("結束時間必須晚於開始時間")).toBeVisible();
});

it("toggles a setting from its cell and keeps Webcam under anti-cheat", () => {
  const settings = fakeSettings();
  const view = render(<Harness settings={settings} />);
  fireEvent.click(screen.getByRole("switch", { name: "防作弊監控" }));
  expect(settings.toggleCheatDetection).toHaveBeenCalledWith(false);
  fireEvent.click(screen.getByRole("switch", { name: "允許斷線重入" }));
  expect(settings.updateField).toHaveBeenCalledWith("allowMultipleJoins", true, true);
  view.unmount();
  render(<Harness settings={fakeSettings({ cheatDetectionEnabled: false, webcamRequired: false })} />);
  expect(screen.getByRole("switch", { name: "要求開啟 Webcam" })).toBeDisabled();
});

it("edits the name, description and rules without placeholders", () => {
  const settings = fakeSettings();
  render(<Harness settings={settings} />);
  fireEvent.change(screen.getByRole("textbox", { name: "考試名稱" }), { target: { value: "期末考" } });
  expect(settings.updateField).toHaveBeenCalledWith("name", "期末考");
  fireEvent.change(screen.getByRole("textbox", { name: "考試說明" }), { target: { value: "帶計算機" } });
  expect(settings.updateField).toHaveBeenCalledWith("description", "帶計算機");
  fireEvent.click(screen.getByRole("button", { name: /^考試規則/ }));
  const rules = screen.getByRole("textbox", { name: "考試規則" });
  expect(rules).not.toHaveAttribute("placeholder");
  fireEvent.change(rules, { target: { value: "- 禁止交談" } });
  expect(settings.updateField).toHaveBeenCalledWith("rules", "- 禁止交談");
});

it("picks the numbering format from its cell", () => {
  const settings = fakeSettings();
  render(<Harness settings={settings} />);
  fireEvent.click(screen.getByRole("radio", { name: "1. 2. 3." }));
  expect(settings.updateField).toHaveBeenCalledWith("expandQuestionNumbers", true, true);
});

it("lets a started exam's calendar open but guards the switches", () => {
  const onAttempt = vi.fn();
  render(<ExamEditGuard active onAttempt={onAttempt}><Harness settings={fakeSettings()} /></ExamEditGuard>);
  fireEvent.pointerDown(screen.getByRole("button", { name: /^開始時間/ }));
  fireEvent.click(screen.getByRole("button", { name: /^開始時間/ }));
  expect(onAttempt).not.toHaveBeenCalled();
  expect(screen.getByRole("grid", { name: "開始時間" })).toBeVisible();
  fireEvent.pointerDown(screen.getByRole("switch", { name: "防作弊監控" }));
  expect(onAttempt).toHaveBeenCalledTimes(1);
});

it("turns the preview to the step a setting shows on", () => {
  const settings = fakeSettings();
  const view = render(<Harness settings={settings} />);
  expect(screen.getByRole("tab", { name: "進場" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(within(group("作答環境")).getByText("QR 簽到簽退"));
  expect(screen.getByRole("tab", { name: "作答" })).toHaveAttribute("aria-selected", "true");
  view.rerender(<Harness settings={{ ...settings, draft: { ...settings.draft!, allowMultipleJoins: true } } as PrepareSettings} />);
  expect(screen.getByRole("tab", { name: "進場" })).toHaveAttribute("aria-selected", "true");
});

it("keeps a tab the teacher picked until another setting is touched", () => {
  render(<Harness settings={fakeSettings()} initial="name" />);
  fireEvent.click(screen.getByRole("tab", { name: "作答" }));
  expect(screen.getByRole("tab", { name: "作答" })).toHaveAttribute("aria-selected", "true");
  fireEvent.focus(screen.getByRole("textbox", { name: "考試說明" }));
  expect(screen.getByRole("tab", { name: "進場" })).toHaveAttribute("aria-selected", "true");
});

it("keeps the same frame while the teacher types, so the student page does not reload", () => {
  const settings = fakeSettings();
  const view = render(<Harness settings={settings} initial="rules" />);
  const frame = screen.getByTitle(/^學生看到/);
  view.rerender(<Harness settings={{ ...settings, draft: { ...settings.draft!, rules: "- 禁止交談" } } as PrepareSettings} initial="rules" />);
  view.rerender(<Harness settings={{ ...settings, draft: { ...settings.draft!, rules: "- 禁止交談\n- 關手機" } } as PrepareSettings} initial="rules" />);
  expect(screen.getByTitle(/^學生看到/)).toBe(frame);
});
