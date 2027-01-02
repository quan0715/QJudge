import { act, render, renderHook } from "@testing-library/react";
import {
  MemoryRouter,
  useLocation,
  useNavigate,
  type NavigateFunction,
} from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { useLayoutEffect, type ReactNode } from "react";
import {
  ReactRouterCopilotSessionLocation,
  useReactRouterCopilotSessionLocation,
} from "./reactRouterCopilotSessionLocation";

describe("ReactRouterCopilotSessionLocation", () => {
  it("preserves unrelated params and defaults to replace navigation", () => {
    const setSearchParams = vi.fn();
    const location = new ReactRouterCopilotSessionLocation(
      new URLSearchParams("tab=history"),
      setSearchParams,
    );

    location.set("session-1");
    expect(setSearchParams).toHaveBeenLastCalledWith(
      new URLSearchParams("tab=history&ai_session_id=session-1"),
      expect.objectContaining({ replace: true }),
    );
    location.set(null, { replace: false });
    expect(setSearchParams).toHaveBeenLastCalledWith(
      new URLSearchParams("tab=history"),
      expect.objectContaining({ replace: false }),
    );
  });

  it("does not navigate when the session param is already in place", () => {
    const setSearchParams = vi.fn();
    const location = new ReactRouterCopilotSessionLocation(
      new URLSearchParams("panel=overview"),
      setSearchParams,
    );

    location.set(null);
    expect(setSearchParams).not.toHaveBeenCalled();
  });

  it("keeps the hook reactive to router search params", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={["/?ai_session_id=session-1"]}>
        {children}
      </MemoryRouter>
    );
    const { result } = renderHook(
      () => useReactRouterCopilotSessionLocation(),
      { wrapper },
    );

    expect(result.current.get()).toBe("session-1");
    act(() => result.current.set("session-2"));
    expect(result.current.get()).toBe("session-2");
  });

  it("keeps the classroom list requested by the agent when the panel selects or clears a session", () => {
    const entry = { pathname: "/classrooms", state: { fromAgent: true } };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={[entry]}>{children}</MemoryRouter>
    );
    const { result } = renderHook(
      () => ({ panel: useReactRouterCopilotSessionLocation(), route: useLocation() }),
      { wrapper },
    );

    for (const id of ["session-1", "session-2", null]) {
      act(() => result.current.panel.set(id));
      expect(new URLSearchParams(result.current.route.search).get("ai_session_id")).toBe(id);
      expect(result.current.route).toMatchObject(entry);
    }
  });

  it("writes against the latest search params from a child layout effect", () => {
    const router: { navigate: NavigateFunction | null; search: string } = {
      navigate: null,
      search: "",
    };

    function ClearOnPanelChange({
      location,
    }: {
      location: ReturnType<typeof useReactRouterCopilotSessionLocation>;
    }) {
      const routerLocation = useLocation();
      const panel = new URLSearchParams(routerLocation.search).get("panel");
      // Mirrors CopilotProvider clearing the session in a layout effect when
      // it becomes disabled, which runs before the parent's passive effects.
      useLayoutEffect(() => {
        if (panel !== "ai-grading") location.set(null);
      }, [location, panel]);
      return null;
    }

    function Harness() {
      const location = useReactRouterCopilotSessionLocation();
      const navigate = useNavigate();
      const { search } = useLocation();
      useLayoutEffect(() => {
        router.navigate = navigate;
        router.search = search;
      }, [navigate, search]);
      return <ClearOnPanelChange location={location} />;
    }

    render(
      <MemoryRouter
        initialEntries={["/admin?panel=ai-grading&ai_session_id=session-1"]}
      >
        <Harness />
      </MemoryRouter>,
    );

    act(() => router.navigate?.("/admin?panel=overview&ai_session_id=session-1"));

    expect(router.search).toBe("?panel=overview");
  });

  it("keeps the session when page navigation drops the param", () => {
    const router: {
      navigate: NavigateFunction | null;
      search: string;
      location: { get(): string | null } | null;
    } = { navigate: null, search: "", location: null };
    const seen: Array<string | null> = [];

    function Harness() {
      const location = useReactRouterCopilotSessionLocation();
      const navigate = useNavigate();
      const { search } = useLocation();
      useLayoutEffect(() => {
        router.navigate = navigate;
        router.search = search;
        router.location = location;
      }, [navigate, search, location]);
      useLayoutEffect(() => location.subscribe((id) => seen.push(id)), [location]);
      return null;
    }

    render(
      <MemoryRouter initialEntries={["/classrooms/1?ai_session_id=session-1"]}>
        <Harness />
      </MemoryRouter>,
    );

    act(() => router.navigate?.("/classrooms/1?panel=announcements"));

    expect(router.location?.get()).toBe("session-1");
    expect(seen).toEqual([]);
    expect(new URLSearchParams(router.search).get("panel")).toBe("announcements");
    expect(new URLSearchParams(router.search).get("ai_session_id")).toBe("session-1");
  });

  it("follows a link that names another session", () => {
    const router: { navigate: NavigateFunction | null } = { navigate: null };
    const seen: Array<string | null> = [];

    function Harness() {
      const location = useReactRouterCopilotSessionLocation();
      const navigate = useNavigate();
      useLayoutEffect(() => {
        router.navigate = navigate;
      }, [navigate]);
      useLayoutEffect(() => location.subscribe((id) => seen.push(id)), [location]);
      return null;
    }

    render(
      <MemoryRouter initialEntries={["/?ai_session_id=session-1"]}>
        <Harness />
      </MemoryRouter>,
    );

    act(() => router.navigate?.("/other?ai_session_id=session-2"));
    expect(seen).toEqual(["session-2"]);
  });

  it("keeps the destination's navigation state when it restores the param", () => {
    const router: { navigate: NavigateFunction | null; state: unknown; search: string } = {
      navigate: null,
      state: null,
      search: "",
    };

    function Harness() {
      useReactRouterCopilotSessionLocation();
      const navigate = useNavigate();
      const { state, search } = useLocation();
      useLayoutEffect(() => {
        router.navigate = navigate;
        router.state = state;
        router.search = search;
      }, [navigate, state, search]);
      return null;
    }

    render(
      <MemoryRouter initialEntries={["/classrooms/1?ai_session_id=session-1"]}>
        <Harness />
      </MemoryRouter>,
    );

    act(() =>
      router.navigate?.("/classrooms", { state: { inaccessibleClassroomId: "1" } }),
    );

    expect(new URLSearchParams(router.search).get("ai_session_id")).toBe("session-1");
    expect(router.state).toEqual({ inaccessibleClassroomId: "1" });
  });
});
