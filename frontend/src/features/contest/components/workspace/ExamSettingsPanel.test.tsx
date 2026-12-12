import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ExamSettingsPanel } from "./ExamSettingsPanel";
import { ExamSettingsProvider, useRegisterLanguage } from "./ExamSettings";
const prefs = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("@/features/auth/hooks/useUserPreferences", () => ({
  useUserPreferences: () => ({ editorFontSize: 14, editorTabSize: 4, updateEditorSettings: prefs.update }),
}));
const options = [{ id: "cpp", label: "C++" }, { id: "python", label: "Python" }];
function Solver({ onChange }: { onChange: (id: string) => void }) {
  useRegisterLanguage({ value: "cpp", options, onChange });
  return null;
}
beforeEach(() => prefs.update.mockReset());
it("sets the editor's font and tab size", () => {
  render(<ExamSettingsProvider><ExamSettingsPanel /></ExamSettingsProvider>);
  fireEvent.change(screen.getByLabelText("字級"), { target: { value: "18" } });
  expect(prefs.update).toHaveBeenCalledWith({ fontSize: 18 });
  fireEvent.change(screen.getByLabelText("縮排"), { target: { value: "2" } });
  expect(prefs.update).toHaveBeenCalledWith({ tabSize: 2 });
});
it("has no language to pick until a problem's editor is on screen", () => {
  render(<ExamSettingsProvider><ExamSettingsPanel /></ExamSettingsProvider>);
  expect(screen.queryByLabelText("程式語言")).toBeNull();
});
it("picks the programming language of the problem being answered", () => {
  const change = vi.fn();
  render(<ExamSettingsProvider><Solver onChange={change} /><ExamSettingsPanel /></ExamSettingsProvider>);
  const select = screen.getByLabelText("程式語言");
  expect(select).toHaveValue("cpp");
  fireEvent.change(select, { target: { value: "python" } });
  expect(change).toHaveBeenCalledWith("python");
});
it("drops the language when the problem goes away", () => {
  const view = render(<ExamSettingsProvider><Solver onChange={vi.fn()} /><ExamSettingsPanel /></ExamSettingsProvider>);
  expect(screen.getByLabelText("程式語言")).toBeVisible();
  view.rerender(<ExamSettingsProvider><ExamSettingsPanel /></ExamSettingsProvider>);
  expect(screen.queryByLabelText("程式語言")).toBeNull();
});
