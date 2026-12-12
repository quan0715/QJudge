import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { SideMenu } from "./SideMenu";

vi.mock("@/shared/contexts/ToastContext", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

const mockCopilotSessions = vi.hoisted(() => ({
  sessions: [] as Array<{
    id: string;
    title: string;
    createdAt: Date;
    updatedAt: Date;
  }>,
  activeSession: {
    status: "empty" as "empty" | "ready",
    id: null as string | null,
    data: null,
    error: null,
  },
  listStatus: "ready",
  error: null,
  create: vi.fn(),
  startNew: vi.fn(),
  select: vi.fn(),
  rename: vi.fn(),
  remove: vi.fn(),
  refresh: vi.fn(),
  clearError: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
}));

const mockAuth = vi.hoisted(() => ({ user: { role: "teacher" } }));

vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => mockAuth,
}));

vi.mock("@copilot", () => ({
  useCopilotSessions: () => mockCopilotSessions,
}));

vi.mock("@/features/chatbot/components/chat-ui/ChatHistoryPanel", () => ({
  ChatHistoryPanel: (props: {
    sessions: Array<{ id: string; title: string }>;
    onSelectSession(id: string): void;
    onDeleteSession(id: string): void;
    onRenameSession(id: string, title: string): void;
    onNewTask?(): void;
  }) => (
    <div>
      {props.sessions.map((session) => (
        <div key={session.id}>
          <button type="button" onClick={() => props.onSelectSession(session.id)}>
            {session.title}
          </button>
          <button
            type="button"
            aria-label={`rename ${session.id}`}
            onClick={() => props.onRenameSession(session.id, "Renamed")}
          />
          <button
            type="button"
            aria-label={`delete ${session.id}`}
            onClick={() => props.onDeleteSession(session.id)}
          />
        </div>
      ))}
      <button type="button" onClick={props.onNewTask}>ui.newTask</button>
    </div>
  ),
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-search">{location.search}</div>;
}

function ChatRouteProbe() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate("/classrooms")}>Leave chat</button>
      <LocationProbe />
    </>
  );
}

describe("SideMenu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.user = { role: "teacher" };
    mockCopilotSessions.sessions = [];
    mockCopilotSessions.activeSession = {
      status: "empty",
      id: null,
      data: null,
      error: null,
    };
    mockCopilotSessions.startNew.mockClear();
    mockCopilotSessions.create.mockResolvedValue(null);
    mockCopilotSessions.select.mockResolvedValue(undefined);
    mockCopilotSessions.rename.mockResolvedValue({ ok: true });
    mockCopilotSessions.remove.mockResolvedValue({
      ok: true,
      activeSessionId: null,
    });
    mockCopilotSessions.refresh.mockResolvedValue(undefined);
  });

  it("starts a local new task and removes the session query", async () => {
    render(
      <MemoryRouter initialEntries={["/chat?ai_session_id=session-1"]}>
        <SideMenu />
        <LocationProbe />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByText("ui.newTask"));

    expect(mockCopilotSessions.startNew).toHaveBeenCalledTimes(1);
    expect(mockCopilotSessions.create).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByTestId("location-search")).toHaveTextContent(""),
    );
  });

  it("selects, renames and removes sessions only through the Copilot hook", async () => {
    const now = new Date();
    mockCopilotSessions.sessions = [
      { id: "session-1", title: "Current", createdAt: now, updatedAt: now },
      { id: "session-2", title: "Other", createdAt: now, updatedAt: now },
    ];
    mockCopilotSessions.activeSession = {
      status: "ready",
      id: "session-1",
      data: null,
      error: null,
    };
    mockCopilotSessions.remove.mockResolvedValue({
      ok: true,
      activeSessionId: "session-2",
    });

    render(
      <MemoryRouter initialEntries={["/chat?ai_session_id=session-1"]}>
        <SideMenu />
        <ChatRouteProbe />
      </MemoryRouter>,
    );

    await waitFor(() => expect(mockCopilotSessions.refresh).toHaveBeenCalled());
    mockCopilotSessions.refresh.mockClear();

    fireEvent.click(await screen.findByText("Other"));
    await waitFor(() => expect(mockCopilotSessions.select).toHaveBeenCalledWith("session-2"));
    expect(screen.getByTestId("location-search")).toHaveTextContent(
      "?ai_session_id=session-2",
    );

    fireEvent.click(screen.getByRole("button", { name: "rename session-1" }));
    await waitFor(() =>
      expect(mockCopilotSessions.rename).toHaveBeenCalledWith("session-1", "Renamed"),
    );

    fireEvent.click(screen.getByRole("button", { name: "delete session-1" }));
    await waitFor(() => expect(mockCopilotSessions.remove).toHaveBeenCalledWith("session-1"));
    expect(mockCopilotSessions.refresh).not.toHaveBeenCalled();
    expect(screen.getByTestId("location-search")).toHaveTextContent(
      "?ai_session_id=session-2",
    );
  });

  it("preserves navigation and skips refresh when session mutations fail", async () => {
    const now = new Date();
    mockCopilotSessions.sessions = [
      { id: "session-1", title: "Current", createdAt: now, updatedAt: now },
    ];
    mockCopilotSessions.activeSession = {
      status: "ready",
      id: "session-1",
      data: null,
      error: null,
    };
    mockCopilotSessions.rename.mockResolvedValue({
      ok: false,
      error: { operation: "update-session" },
    });
    mockCopilotSessions.remove.mockResolvedValue({
      ok: false,
      activeSessionId: "session-1",
      error: { operation: "update-session" },
    });

    render(
      <MemoryRouter initialEntries={["/chat?ai_session_id=session-1"]}>
        <SideMenu />
        <LocationProbe />
      </MemoryRouter>,
    );

    await waitFor(() => expect(mockCopilotSessions.refresh).toHaveBeenCalled());
    mockCopilotSessions.refresh.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "rename session-1" }));
    await waitFor(() => expect(mockCopilotSessions.rename).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "delete session-1" }));
    await waitFor(() => expect(mockCopilotSessions.remove).toHaveBeenCalled());

    expect(mockCopilotSessions.refresh).not.toHaveBeenCalled();
    expect(screen.getByTestId("location-search")).toHaveTextContent(
      "?ai_session_id=session-1",
    );
  });

  it("navigates to the replacement returned after deleting the active session", async () => {
    const now = new Date();
    mockCopilotSessions.sessions = [
      { id: "session-1", title: "Current", createdAt: now, updatedAt: now },
    ];
    mockCopilotSessions.activeSession = {
      status: "ready",
      id: "session-1",
      data: null,
      error: null,
    };
    mockCopilotSessions.remove.mockResolvedValue({
      ok: true,
      activeSessionId: "session-replacement",
    });

    render(
      <MemoryRouter initialEntries={["/chat?ai_session_id=session-1"]}>
        <SideMenu />
        <LocationProbe />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "delete session-1" }));
    await waitFor(() => expect(mockCopilotSessions.remove).toHaveBeenCalledWith("session-1"));

    await waitFor(() => {
      expect(screen.getByTestId("location-search")).toHaveTextContent(
        "?ai_session_id=session-replacement",
      );
    });
  });

  it("keeps only the teacher's Chat link outside classrooms", async () => {
    render(
      <MemoryRouter initialEntries={["/question-banks"]}>
        <SideMenu />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("button", { name: "Chat" })).toBeInTheDocument();
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Home" })).not.toBeInTheDocument();
    expect(screen.queryByText("Classroom 1")).not.toBeInTheDocument();
  });

  it("shows no home or classroom list to a student outside classrooms", async () => {
    mockAuth.user = { role: "student" };

    render(
      <MemoryRouter initialEntries={["/question-banks"]}>
        <SideMenu />
      </MemoryRouter>,
    );

    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Home" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Chat" })).not.toBeInTheDocument();
    expect(screen.queryByText("Classroom 1")).not.toBeInTheDocument();
  });

  it("drops the home link on the chat route", async () => {
    render(
      <MemoryRouter initialEntries={["/chat"]}>
        <SideMenu />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("button", { name: "Chat" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Home" })).not.toBeInTheDocument();
  });
});
