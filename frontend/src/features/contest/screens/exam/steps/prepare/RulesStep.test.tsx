import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ExamEditGuard } from "../../ExamEditGuard";
import { RulesStep } from "./RulesStep";
import type { PrepareSettings, PublishDraft } from "./usePrepareSettings";

const baseDraft: PublishDraft = {
  name: "期中考", description: "", rules: "", startTime: "", endTime: "",
  attendanceCheckEnabled: false, attendancePhotoPolicy: "room", cheatDetectionEnabled: true, webcamRequired: true,
  allowMultipleJoins: false, scoreboardVisibleDuringContest: false, expandQuestionNumbers: false,
};

function fakeSettings(patch: Partial<PublishDraft> = {}) {
  return {
    draft: { ...baseDraft, ...patch },
    updateField: vi.fn(),
    toggleCheatDetection: vi.fn(),
  } as unknown as PrepareSettings;
}

function Harness({ settings, initialOpen = false }: { settings: PrepareSettings; initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  return <RulesStep settings={settings} isPaper done open={open} onOpenChange={setOpen} />;
}

it("summarizes the rules in one line, muting what is off", () => {
  render(<Harness settings={fakeSettings()} />);
  expect(screen.getByText(/需要 Webcam/)).toBeInTheDocument();
  expect(screen.getByText("不簽到")).toHaveAttribute("data-off", "true");
  expect(screen.getByText(/防作弊開啟/)).not.toHaveAttribute("data-off");
});

it("turns the webcam off together with anti-cheat", () => {
  const settings = fakeSettings();
  const { rerender } = render(<Harness settings={settings} initialOpen />);
  expect(screen.getByRole("switch", { name: "要求開啟 Webcam" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "防作弊監控" }));
  expect(settings.toggleCheatDetection).toHaveBeenCalledWith(false);
  rerender(<Harness settings={fakeSettings({ cheatDetectionEnabled: false, webcamRequired: false })} initialOpen />);
  expect(screen.queryByRole("switch", { name: "要求開啟 Webcam" })).toBeNull();
});

it("edits name, description and markdown rules with a preview", () => {
  const settings = fakeSettings({ rules: "**禁止交談**" });
  render(<Harness settings={settings} initialOpen />);
  fireEvent.change(screen.getByLabelText("考試名稱"), { target: { value: "期末考" } });
  expect(settings.updateField).toHaveBeenCalledWith("name", "期末考");
  fireEvent.click(screen.getByRole("button", { name: "預覽規則" }));
  expect(screen.getByText("禁止交談")).toBeVisible();
});

it("has no placeholder copy", () => {
  render(<Harness settings={fakeSettings()} initialOpen />);
  expect(screen.queryByPlaceholderText(/學生點開預覽時會看到|可使用 Markdown/)).toBeNull();
});

it("lets the teacher open and close the rules under ExamEditGuard but guards the switches", () => {
  const onAttempt = vi.fn();
  render(<ExamEditGuard active onAttempt={onAttempt}><Harness settings={fakeSettings()} /></ExamEditGuard>);
  const edit = screen.getByRole("button", { name: "修改" });
  fireEvent.pointerDown(edit);
  fireEvent.click(edit);
  expect(onAttempt).not.toHaveBeenCalled();
  fireEvent.pointerDown(screen.getByRole("switch", { name: "防作弊監控" }));
  expect(onAttempt).toHaveBeenCalledTimes(1);
  const done = screen.getByRole("button", { name: "完成" });
  fireEvent.pointerDown(done);
  fireEvent.click(done);
  expect(onAttempt).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("switch", { name: "防作弊監控" })).toBeNull();
});
