import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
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
  return <ExamSettingsView contest={contest} paper={null} settings={settings} focus={focus}
    onFocus={(next) => { setFocus(next); onFocus?.(next); }} />;
}

const cell = (name: string) => screen.getByRole("button", { name: new RegExp("^" + name) });

it("opens on the setting named in the link", () => {
  render(<Harness settings={fakeSettings({ attendanceCheckEnabled: true })} initial="attendance" />);
  expect(cell("QR 簽到簽退")).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("radiogroup", { name: "簽到佐證照片" })).toBeVisible();
});

it("focuses one cell at a time", () => {
  const onFocus = vi.fn();
  render(<Harness settings={fakeSettings()} onFocus={onFocus} />);
  fireEvent.click(cell("時段"));
  expect(onFocus).toHaveBeenLastCalledWith("schedule");
  expect(screen.getByRole("grid", { name: "開始時間" })).toBeVisible();
  fireEvent.click(cell("題號"));
  expect(onFocus).toHaveBeenLastCalledWith("numbering");
  expect(screen.queryByRole("grid")).toBeNull();
  expect(screen.getAllByRole("button", { expanded: true })).toHaveLength(1);
});

it("says an unset window is unset and picks its days and times in place", () => {
  const settings = fakeSettings({ startTime: "", endTime: "" });
  render(<Harness settings={settings} initial="schedule" />);
  expect(within(cell("時段")).getByText("未設定")).toBeVisible();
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
  render(<Harness settings={settings} initial="name" />);
  fireEvent.change(screen.getByRole("textbox", { name: "考試名稱" }), { target: { value: "期末考" } });
  expect(settings.updateField).toHaveBeenCalledWith("name", "期末考");
  fireEvent.click(cell("考試規則"));
  const rules = screen.getByRole("textbox", { name: "考試規則" });
  expect(rules).not.toHaveAttribute("placeholder");
  fireEvent.change(rules, { target: { value: "- 禁止交談" } });
  expect(settings.updateField).toHaveBeenCalledWith("rules", "- 禁止交談");
});

it("picks the numbering format from its cell", () => {
  const settings = fakeSettings();
  render(<Harness settings={settings} initial="numbering" />);
  fireEvent.click(screen.getByRole("radio", { name: "1. 2. 3." }));
  expect(settings.updateField).toHaveBeenCalledWith("expandQuestionNumbers", true, true);
});

it("lets a started exam's cells open but guards the switches", () => {
  const onAttempt = vi.fn();
  render(<ExamEditGuard active onAttempt={onAttempt}><Harness settings={fakeSettings()} /></ExamEditGuard>);
  fireEvent.pointerDown(cell("時段"));
  fireEvent.click(cell("時段"));
  expect(onAttempt).not.toHaveBeenCalled();
  fireEvent.pointerDown(screen.getByRole("switch", { name: "防作弊監控" }));
  expect(onAttempt).toHaveBeenCalledTimes(1);
});

it("turns the preview to what a setting changes and marks the spot", () => {
  const settings = fakeSettings();
  const view = render(<Harness settings={settings} />);
  expect(screen.getByRole("tab", { name: "考試首頁" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(cell("QR 簽到簽退"));
  expect(screen.getByRole("tab", { name: "簽到" })).toHaveAttribute("aria-selected", "true");
  view.rerender(<Harness settings={{ ...settings, draft: { ...settings.draft!, allowMultipleJoins: true } } as PrepareSettings} />);
  expect(screen.getByRole("tab", { name: "開考前檢查" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByTestId("student-frame").querySelector("[data-flash]")).toHaveTextContent(/斷線後可以直接重新進入/);
});

it("updates the preview as the teacher types the name", () => {
  const settings = fakeSettings();
  const view = render(<Harness settings={settings} initial="name" />);
  view.rerender(<Harness settings={{ ...settings, draft: { ...settings.draft!, name: "期末考" } } as PrepareSettings} initial="name" />);
  expect(within(screen.getByTestId("student-frame")).getByRole("heading", { name: "期末考" })).toBeInTheDocument();
});

it("keeps a tab the teacher picked until another setting is touched", () => {
  render(<Harness settings={fakeSettings()} initial="name" />);
  fireEvent.click(screen.getByRole("tab", { name: "排行榜" }));
  expect(screen.getByRole("tab", { name: "排行榜" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(cell("題號"));
  expect(screen.getByRole("tab", { name: "試卷" })).toHaveAttribute("aria-selected", "true");
});

it("keeps the student's screen in place while the teacher types, so its scroll holds", () => {
  const settings = fakeSettings();
  const view = render(<Harness settings={settings} initial="rules" />);
  const frame = screen.getByTestId("student-frame");
  view.rerender(<Harness settings={{ ...settings, draft: { ...settings.draft!, rules: "- 禁止交談" } } as PrepareSettings} initial="rules" />);
  view.rerender(<Harness settings={{ ...settings, draft: { ...settings.draft!, rules: "- 禁止交談\n- 關手機" } } as PrepareSettings} initial="rules" />);
  expect(screen.getByTestId("student-frame")).toBe(frame);
  expect(frame.querySelector("[data-flash]")).not.toBeNull();
});
