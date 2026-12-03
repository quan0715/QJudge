import type { ReactElement } from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getClassroom } from "@/infrastructure/api/repositories/classroom.repository";
import {
  RequireAdmin,
  RequireClassroomManager,
  RequirePendingOnboarding,
  RequireTeacherOrAdmin,
} from "./RouteGuards";

const mockAuth = vi.hoisted(() => ({
  user: { id: 7, username: "ta", role: "student" } as {
    id: number;
    username: string;
    role: string;
    onboarding_completed_at?: string;
  },
  loading: false,
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => mockAuth,
}));

vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({
  getClassroom: vi.fn(),
}));

function renderGuard(guard: ReactElement, entry: string, guardedPath: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route element={guard}>
          <Route path={guardedPath} element={<div>guarded</div>} />
        </Route>
        <Route path="/classrooms" element={<div>classrooms landing</div>} />
        <Route path="/classrooms/:classroomId" element={<div>classroom page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("role guards", () => {
  beforeEach(() => {
    mockAuth.user = { id: 7, username: "ta", role: "student" };
  });

  it("sends a student away from teacher pages to the classrooms landing", () => {
    renderGuard(<RequireTeacherOrAdmin />, "/question-banks", "/question-banks");

    expect(screen.getByText("classrooms landing")).toBeInTheDocument();
    expect(screen.queryByText("guarded")).not.toBeInTheDocument();
  });

  it("sends a non-admin away from system pages to the classrooms landing", () => {
    renderGuard(<RequireAdmin />, "/system", "/system");

    expect(screen.getByText("classrooms landing")).toBeInTheDocument();
  });

  it("sends an onboarded user away from onboarding to the classrooms landing", () => {
    mockAuth.user = {
      id: 7,
      username: "ta",
      role: "student",
      onboarding_completed_at: "2026-01-01T00:00:00Z",
    };
    renderGuard(<RequirePendingOnboarding />, "/onboarding", "/onboarding");

    expect(screen.getByText("classrooms landing")).toBeInTheDocument();
  });
});

describe("RequireClassroomManager", () => {
  beforeEach(() => {
    vi.mocked(getClassroom).mockReset();
    mockAuth.user = { id: 7, username: "ta", role: "student" };
  });

  it("returns an ordinary member to the classroom when no contest is in the path", async () => {
    vi.mocked(getClassroom).mockResolvedValue({
      currentUserRole: "member",
    } as Awaited<ReturnType<typeof getClassroom>>);

    renderGuard(
      <RequireClassroomManager />,
      "/classrooms/classroom-1/settings",
      "/classrooms/:classroomId/settings",
    );

    expect(await screen.findByText("classroom page")).toBeInTheDocument();
    expect(screen.queryByText("guarded")).not.toBeInTheDocument();
  });

  it("allows a classroom TA even when their platform role is student", async () => {
    vi.mocked(getClassroom).mockResolvedValue({
      currentUserRole: "manager",
    } as Awaited<ReturnType<typeof getClassroom>>);

    render(
      <MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1/admin"]}>
        <Routes>
          <Route element={<RequireClassroomManager />}>
            <Route
              path="/classrooms/:classroomId/contest/:contestId/admin"
              element={<div>contest admin</div>}
            />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("contest admin")).toBeInTheDocument();
    expect(getClassroom).toHaveBeenCalledWith("classroom-1");
  });

  it("redirects an ordinary classroom member to the contest", async () => {
    vi.mocked(getClassroom).mockResolvedValue({
      currentUserRole: "member",
    } as Awaited<ReturnType<typeof getClassroom>>);

    render(
      <MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1/admin"]}>
        <Routes>
          <Route element={<RequireClassroomManager />}>
            <Route
              path="/classrooms/:classroomId/contest/:contestId/admin"
              element={<div>contest admin</div>}
            />
          </Route>
          <Route
            path="/classrooms/:classroomId/contest/:contestId"
            element={<div>contest dashboard</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("contest dashboard")).toBeInTheDocument();
    expect(screen.queryByText("contest admin")).not.toBeInTheDocument();
  });
});
