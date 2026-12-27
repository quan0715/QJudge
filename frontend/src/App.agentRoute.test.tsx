import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

vi.mock("react-i18next", async (importOriginal) => importOriginal());
vi.mock("@/features/chatbot/components/ChatStandalonePage", () => ({ default: () => <p>Chat page</p> }));
vi.mock("@/features/classroom/screens/ClassroomLandingScreen", () => ({ default: () => <p>Classrooms page</p> }));
vi.mock("@/features/auth/components/layout/AuthLayout", () => ({ default: () => <p>Login page</p> }));

const SESSION_KEY = "copilot:last-session-id";
const storage = new Map<string, string>();
const requests: string[] = [];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function mockServer(role: "teacher" | "student" | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (target: RequestInfo | URL) => {
      const { pathname } = new URL(String(target instanceof Request ? target.url : target), window.location.origin);
      requests.push(pathname);
      if (pathname === "/api/v1/users/me" && role) {
        return json({
          data: { id: 7, username: "teacher", role, onboarding_completed_at: "2026-01-01T00:00:00Z" },
          meta: {},
        });
      }
      if (pathname === "/api/v1/users/me") return json({ errors: [] }, 401);
      if (pathname === "/api/v1/ai/agent-session/") {
        return json({
          session_id: "agent-1",
          messages: [],
          active_run: null,
          created_at: "2026-12-25T00:00:00Z",
          updated_at: "2026-12-25T00:00:00Z",
        });
      }
      return json({ data: [], results: [], meta: {} });
    }),
  );
}

function openPath(path: string) {
  window.history.replaceState(null, "", path);
  render(<App />);
}

beforeEach(() => {
  requests.length = 0;
  storage.clear();
  vi.mocked(window.localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
  vi.mocked(window.localStorage.setItem).mockImplementation((key, value) => void storage.set(key, value));
  vi.mocked(window.localStorage.removeItem).mockImplementation((key) => void storage.delete(key));
  HTMLElement.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("/agent", () => {
  it("opens without touching the conversation of the chat panel", async () => {
    storage.set("workspace_right_open", "true");
    storage.set(SESSION_KEY, "old");
    mockServer("teacher");
    openPath("/agent");

    expect(await screen.findByRole("textbox", { name: "訊息" }, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(requests).toContain("/api/v1/ai/agent-session/"));
    expect(window.location.search).not.toContain("ai_session_id");
    expect(storage.get(SESSION_KEY)).toBe("old");
    expect(requests.filter((path) => path.startsWith("/api/v1/ai/sessions"))).toEqual([]);
  });

  it("sends a student to the classrooms", async () => {
    mockServer("student");
    openPath("/agent");

    expect(await screen.findByText("Classrooms page")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/classrooms");
    expect(requests).not.toContain("/api/v1/ai/agent-session/");
  });

  it("sends a signed-out visitor to the login page", async () => {
    mockServer(null);
    openPath("/agent");

    expect(await screen.findByText("Login page")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/login");
  });
});

describe("other routes", () => {
  it.each([
    ["/chat", "Chat page"],
    ["/classrooms", "Classrooms page"],
  ])("still opens %s", async (path, text) => {
    mockServer("teacher");
    openPath(path);

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(window.location.pathname).toBe(path);
  });
});
