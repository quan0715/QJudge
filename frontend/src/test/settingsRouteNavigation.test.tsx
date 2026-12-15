import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassroomDetailScreen from "@/features/classroom/screens/ClassroomDetailScreen";
import QuestionBankDetailScreen from "@/features/question-banks/screens/QuestionBankDetailScreen";

const { read, write, notify } = vi.hoisted(() => ({
  read: vi.fn(), write: vi.fn(), notify: vi.fn(),
}));
vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({
  getClassroom: read,
  updateClassroom: write,
  getClassroomMyResults: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/infrastructure/api/repositories/questionBank.repository", () => ({
  getBank: read, update: write, listQuestions: async () => [],
}));
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({ showToast: notify }) }));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role: "teacher" } }) }));
vi.mock("react-i18next", async (importOriginal) => {
  const t = (key: string, fallback?: string) => fallback ?? key;
  return { ...await importOriginal<typeof import("react-i18next")>(), useTranslation: () => ({ t }) };
});
vi.mock("@/shared/ui/modal/SettingsModal", () => ({
  SettingsModal: ({ renderPanel }: { renderPanel: (id: string) => React.ReactNode }) => renderPanel("general"),
}));
vi.mock("@/features/app/components/workspace/TeacherWorkspaceChrome", () => ({
  TeacherWorkspaceFrame: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TeacherBrand: () => null, TeacherClassroomSwitcher: () => null,
  TeacherWorkspaceActions: () => null,
}));
vi.mock("@/features/app/components/workspace/SidebarAccount", () => ({
  SidebarAccount: () => null,
}));
vi.mock("@/features/app/components/workspace/AiAssistantNavButton", () => ({
  AiAssistantNavButton: () => null,
}));
vi.mock("@/shared/ui/theme/ThemeContext", () => ({ useTheme: () => ({ theme: "white" }) }));
vi.mock("@/shared/ui/image", () => ({ SettingsImageUpload: () => null }));
vi.mock("@/features/classroom/components/AnnouncementModal", () => ({ AnnouncementModal: () => null }));
vi.mock("@/features/classroom/components/CreateContestModal", () => ({ default: () => null }));
vi.mock("@/features/question-banks/components/QuestionEditModal", () => ({ default: () => null }));
vi.mock("@/features/question-banks/components/ImportInboxModal", () => ({ ImportInboxModal: () => null }));
vi.mock("@/features/question-banks/components/QuestionBankProblemManagementPanel", () => ({ default: () => null }));

function resource(id: string, name: string) {
  return { id, name, ownerUsername: "teacher", category: "exam", currentUserRole: "owner", members: [], contests: [], announcements: [] };
}

const routes = [
  { path: "/classrooms/:classroomId/settings", prefix: "/classrooms/", suffix: "/settings", screen: <ClassroomDetailScreen /> },
  { path: "/question-banks/:bankId", prefix: "/question-banks/", suffix: "", screen: <QuestionBankDetailScreen /> },
];

describe.each(routes)("$path", ({ path, prefix, suffix, screen: element }) => {
  beforeEach(() => {
    read.mockReset().mockImplementation(async (id: string) => resource(id, id.toUpperCase()));
    write.mockReset().mockResolvedValue(undefined);
  });

  function enterRoute() {
    const router = createMemoryRouter([{ path, element }], { initialEntries: [prefix + "a" + suffix] });
    render(<RouterProvider router={router} />);
    return router;
  }

  it.each(["initial load", "settings refresh", "queued edit"])("keeps B editable when A's %s returns late", async (operation) => {
    const late = Promise.withResolvers<ReturnType<typeof resource>>();
    const writeA = Promise.withResolvers<void>();
    if (operation === "initial load") read.mockReturnValueOnce(late.promise);
    const router = enterRoute();
    if (operation !== "initial load") {
      const name = await screen.findByDisplayValue("A");
      read.mockImplementation(async (id: string) => id === "a" ? late.promise : resource(id, id.toUpperCase()));
      if (operation === "queued edit") write.mockReturnValueOnce(writeA.promise);
      fireEvent.change(name, { target: { value: "Edit A" } });
      await waitFor(() => expect(write).toHaveBeenCalledWith("a", expect.objectContaining({ name: "Edit A" })), { timeout: 3000 });
      if (operation === "settings refresh") {
        await waitFor(() => expect(read.mock.calls).toEqual([["a"], ["a"]]));
      }
    }

    await act(() => router.navigate(prefix + "b" + suffix));
    await screen.findByDisplayValue("B");
    if (operation === "queued edit") {
      await act(async () => writeA.resolve());
      expect(read).toHaveBeenLastCalledWith("a");
    }
    await act(async () => late.resolve(resource("a", "Late A")));
    const name = screen.getByDisplayValue("B");
    fireEvent.change(name, { target: { value: "Edit B" } });
    await waitFor(() => expect(write).toHaveBeenLastCalledWith("b", expect.objectContaining({ name: "Edit B" })), { timeout: 3000 });
  });
});
