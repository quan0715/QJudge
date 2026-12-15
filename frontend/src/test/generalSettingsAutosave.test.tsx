import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import type { QuestionBank } from "@/core/entities/question-bank.entity";
import { ClassroomSettingsGeneralPanel } from "@/features/classroom/components/ClassroomSettingsGeneralPanel";
import { QuestionBankSettingsGeneralPanel } from "@/features/question-banks/components/QuestionBankSettingsGeneralPanel";

const { write, notify } = vi.hoisted(() => ({ write: vi.fn(), notify: vi.fn() }));
vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({ updateClassroom: write }));
vi.mock("@/infrastructure/api/repositories/questionBank.repository", () => ({ update: write }));
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({ showToast: notify }) }));
vi.mock("@/shared/ui/theme/ThemeContext", () => ({ useTheme: () => ({ theme: "white" }) }));
vi.mock("@/shared/ui/image", () => ({
  SettingsImageUpload: () => <div data-testid="settings-image-upload-stub" />,
}));
vi.mock("react-i18next", () => {
  const t = (key: string, fallback?: string) => fallback ?? key;
  return { useTranslation: () => ({ t }) };
});

const refresh = async () => {};
const panels = {
  classroom: (id: string, name: string) => (
    <ClassroomSettingsGeneralPanel
      classroom={{ id, name } as ClassroomDetail} onRefresh={refresh} onOpenDeleteConfirm={vi.fn()}
    />
  ),
  questionBank: (id: string, name: string) => (
    <QuestionBankSettingsGeneralPanel bank={{ id, name } as QuestionBank} onRefresh={refresh} />
  ),
};

const editName = (name: string) => {
  fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: name } });
};
const waitForSave = () => act(() => vi.advanceTimersByTimeAsync(800));

describe.each(Object.entries(panels))("%s settings autosave", (_kind, panel) => {
  beforeEach(() => {
    vi.useFakeTimers();
    write.mockReset().mockResolvedValue(undefined);
    notify.mockClear();
  });
  afterEach(() => { vi.useRealTimers(); });

  it("saves edits made while the previous save and refresh are in progress", async () => {
    const first = Promise.withResolvers<void>();
    write.mockReturnValueOnce(first.promise);
    const { rerender } = render(panel("a", "Original"));
    editName("First");
    await waitForSave();
    expect(write).toHaveBeenCalledTimes(1);
    editName("Second");
    await waitForSave();
    rerender(panel("a", "First"));
    expect(screen.getAllByRole("textbox")[0]).toHaveValue("Second");
    await act(async () => first.resolve());
    expect(write).toHaveBeenLastCalledWith("a", expect.objectContaining({ name: "Second" }));
  });

  it("flushes a pending edit to its original resource when switching", async () => {
    const { rerender } = render(panel("a", "Original"));
    editName("Saved before leaving");
    rerender(panel("b", "New resource"));
    await act(async () => {});
    expect(write).toHaveBeenCalledWith("a", expect.objectContaining({ name: "Saved before leaving" }));
    expect(screen.getAllByRole("textbox")[0]).toHaveValue("New resource");
    editName("New edit");
    await waitForSave();
    expect(write).toHaveBeenLastCalledWith("b", expect.objectContaining({ name: "New edit" }));
  });

  it("offers no icon picker and saves without an icon", async () => {
    render(panel("a", "Original"));
    expect(screen.queryByTitle("書本")).toBeNull();
    editName("Updated");
    await waitForSave();
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][1]).toEqual(expect.objectContaining({ name: "Updated" }));
    expect(write.mock.calls[0][1]).not.toHaveProperty("icon");
  });

  it("reports a failed write and allows retrying the same value", async () => {
    write.mockRejectedValueOnce(new Error("save failed"));
    render(panel("a", "Original"));
    editName("Failed");
    await waitForSave();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ kind: "error", subtitle: "save failed" }));
    editName("");
    await waitForSave();
    expect(write).toHaveBeenCalledTimes(1);
    editName("Failed");
    await waitForSave();
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith("a", expect.objectContaining({ name: "Failed" }));
  });
});

describe("cover editor presence", () => {
  it("removes cover editing from classroom general settings while keeping it on question banks", () => {
    const first = render(panels.classroom("a", "Classroom A"));
    expect(screen.queryByTestId("settings-image-upload-stub")).toBeNull();
    expect(screen.queryByText("coverImage")).toBeNull();
    first.unmount();

    render(panels.questionBank("b", "Bank B"));
    expect(screen.getByTestId("settings-image-upload-stub")).toBeInTheDocument();
  });
});
