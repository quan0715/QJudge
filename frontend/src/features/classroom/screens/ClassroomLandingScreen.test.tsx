import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Classroom } from "@/core/entities/classroom.entity";
import ClassroomLandingScreen from "./ClassroomLandingScreen";

const mocks = vi.hoisted(() => ({
  getClassrooms: vi.fn(),
  createClassroom: vi.fn(),
  readLastClassroomId: vi.fn(),
  user: { id: 7, role: "student" } as { id: number; role: string },
}));

vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({
  getClassrooms: mocks.getClassrooms,
  createClassroom: mocks.createClassroom,
}));
vi.mock("@/infrastructure/browser/lastClassroom", () => ({
  readLastClassroomId: mocks.readLastClassroomId,
}));
vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock("@/shared/contexts/ToastContext", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/features/app/components/workspace/TeacherWorkspaceChrome", () => ({
  TeacherWorkspaceFrame: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  StandaloneWorkspaceTopBar: () => null,
}));
vi.mock("../components/CreateClassroomModal", () => ({
  CreateClassroomModal: ({
    open,
    onSubmit,
  }: {
    open: boolean;
    onSubmit: (n: string, d: string) => Promise<void>;
  }) =>
    open ? (
      <button type="button" onClick={() => void onSubmit("新教室", "")}>
        送出建立
      </button>
    ) : null,
}));

const room = (id: string, name: string, role: Classroom["currentUserRole"]) =>
  ({ id, name, currentUserRole: role }) as unknown as Classroom;

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

const renderScreen = (state?: unknown) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: "/classrooms", state }]}>
      <Routes>
        <Route path="/classrooms" element={<ClassroomLandingScreen />} />
        <Route path="/classrooms/:id" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe("ClassroomLandingScreen", () => {
  beforeEach(() => {
    mocks.getClassrooms.mockReset();
    mocks.createClassroom.mockReset();
    mocks.readLastClassroomId.mockReset().mockReturnValue(null);
    mocks.user = { id: 7, role: "student" };
  });

  it("lets a teacher leaving the agent choose another classroom even with a remembered room", async () => {
    mocks.user = { id: 7, role: "teacher" };
    mocks.readLastClassroomId.mockReturnValue("b");
    mocks.getClassrooms.mockResolvedValue([room("a", "Algorithms", "owner"), room("b", "Python", "manager")]);
    renderScreen({ fromAgent: true });
    expect(await screen.findByRole("button", { name: /Python/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Algorithms/ }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms/a"));
  });

  it("redirects to the remembered classroom and requests scope mine", async () => {
    mocks.readLastClassroomId.mockReturnValue("b");
    mocks.getClassrooms.mockResolvedValue([
      room("a", "A", "owner"),
      room("b", "B", "member"),
    ]);
    renderScreen();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms/b"));
    expect(mocks.getClassrooms).toHaveBeenCalledWith("mine");
    expect(mocks.readLastClassroomId).toHaveBeenCalledWith(7);
  });

  it("falls back to the first sorted classroom when the memory is stale", async () => {
    mocks.readLastClassroomId.mockReturnValue("gone");
    mocks.getClassrooms.mockResolvedValue([
      room("b", "B", "member"),
      room("a", "A", "owner"),
    ]);
    renderScreen();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms/a"));
  });

  it("skips a classroom that detail reported as inaccessible", async () => {
    mocks.readLastClassroomId.mockReturnValue("x");
    mocks.getClassrooms.mockResolvedValue([room("x", "X", "owner"), room("y", "Y", "member")]);
    renderScreen({ inaccessibleClassroomId: "x" });
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms/y"));
  });

  it("shows the empty state when the only classroom is inaccessible", async () => {
    mocks.getClassrooms.mockResolvedValue([room("x", "X", "owner")]);
    renderScreen({ inaccessibleClassroomId: "x" });
    expect(await screen.findByText("尚未加入任何教室")).toBeInTheDocument();
    expect(screen.queryByTestId("where")).toBeNull();
  });

  it("shows only the title for a student with no classrooms", async () => {
    mocks.getClassrooms.mockResolvedValue([]);
    renderScreen();
    expect(await screen.findByText("尚未加入任何教室")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("lets a teacher create a classroom and navigates to it", async () => {
    mocks.user = { id: 7, role: "teacher" };
    mocks.getClassrooms.mockResolvedValue([]);
    mocks.createClassroom.mockResolvedValue({ id: "new-1" });
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "建立教室" }));
    fireEvent.click(screen.getByRole("button", { name: "送出建立" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms/new-1"));
    expect(mocks.createClassroom).toHaveBeenCalledWith({ name: "新教室", description: "" });
  });

  it("shows an error state and does not navigate when loading fails", async () => {
    mocks.getClassrooms.mockRejectedValue(new Error("boom"));
    renderScreen();
    expect(await screen.findByText("載入教室失敗")).toBeInTheDocument();
    expect(screen.queryByTestId("where")).toBeNull();
  });
});
