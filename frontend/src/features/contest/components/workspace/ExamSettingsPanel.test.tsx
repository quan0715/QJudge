import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ExamSettingsPanel } from "./ExamSettingsPanel";
import { useRegisterLanguage } from "./ExamSettings";
import { ExamSettingsProvider } from "./ExamSettingsProvider";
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
async function choose(label: RegExp, name: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: label }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitemradio", { name }));
}
it("sets the editor's font size", async () => {
  render(<ExamSettingsProvider><ExamSettingsPanel /></ExamSettingsProvider>);
  await choose(/^字級/, "18");
  expect(prefs.update).toHaveBeenCalledWith({ fontSize: 18 });
});
it("sets the editor indentation", async () => {
  render(<ExamSettingsProvider><ExamSettingsPanel /></ExamSettingsProvider>);
  await choose(/^縮排/, "2");
  expect(prefs.update).toHaveBeenCalledWith({ tabSize: 2 });
});
it("has no language to pick until a problem's editor is on screen", () => {
  render(<ExamSettingsProvider><ExamSettingsPanel /></ExamSettingsProvider>);
  expect(screen.queryByRole("button", { name: /^程式語言/ })).toBeNull();
});
it("picks the programming language of the problem being answered", async () => {
  const change = vi.fn();
  render(<ExamSettingsProvider><Solver onChange={change} /><ExamSettingsPanel /></ExamSettingsProvider>);
  await choose(/^程式語言 C\+\+/, "Python");
  expect(change).toHaveBeenCalledWith("python");
});
it("drops the language when the problem goes away", () => {
  const view = render(<ExamSettingsProvider><Solver onChange={vi.fn()} /><ExamSettingsPanel /></ExamSettingsProvider>);
  expect(screen.getByRole("button", { name: /^程式語言/ })).toBeVisible();
  view.rerender(<ExamSettingsProvider><ExamSettingsPanel /></ExamSettingsProvider>);
  expect(screen.queryByRole("button", { name: /^程式語言/ })).toBeNull();
});
