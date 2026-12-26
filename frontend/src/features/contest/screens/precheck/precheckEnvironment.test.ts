import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SetStateAction } from "react";
import {
  applyPreflightFailureToEnvChecks,
  eligibilityChecks,
  createEnvironmentChecks,
  groupEligibilityChecks,
  groupEnvironmentChecks,
  interactionError,
  runEnvChecks,
  runStartPreflightValidation,
  type CheckItem,
} from "./precheckEnvironment";
import { setPrecheckScreenShareHandoff, clearPrecheckScreenShareHandoff } from "@/features/contest/anticheat/screenShareHandoffStore";

const t = (_key: string, fallback?: string) => fallback ?? _key;

const mockWebglRenderer = (renderer: string, exposeRenderer = true) => {
  const gl = {
    RENDERER: 0x1f01,
    isContextLost: () => false,
    getParameter: (parameter: number) => parameter === 0x9246 ? renderer : "WebKit WebGL",
    getExtension: (name: string) => {
      if (name === "WEBGL_debug_renderer_info" && exposeRenderer) return { UNMASKED_RENDERER_WEBGL: 0x9246 };
      if (name === "WEBGL_lose_context") return { loseContext: () => {} };
      return null;
    },
  };
  return vi.spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockReturnValue(gl as unknown as WebGLRenderingContext);
};

describe("precheckEnvironment", () => {
  it("evaluates submission and preview rules on the current exam", () => {
    const exam = { examStatus: "submitted" as const, allowMultipleJoins: false };
    expect(eligibilityChecks(t as never, exam, false).map(item => item.status)).toEqual(["pass", "fail"]);
    expect(eligibilityChecks(t as never, { ...exam, allowMultipleJoins: true }, false)[1].status).toBe("pass");
    expect(eligibilityChecks(t as never, { ...exam, attendanceCheckEnabled: true }, true)
      .map(item => item.status)).toEqual(["pass", "pass", "pass"]);
    expect(eligibilityChecks(t as never, { ...exam, attendanceCheckEnabled: true, attendancePatrol: true }, true))
      .toHaveLength(2);
  });


  it("adds attendance eligibility check when QR attendance is required", () => {
    const checks = eligibilityChecks(t as never, {
      allowMultipleJoins: false, attendanceStatus: { attendanceRequired: true, checkInStatus: "teacher_assisted" },
    }, false);
    expect(checks.at(-1)?.status).toBe("pass");

    expect(checks.map((check) => check.id)).toEqual([
      "participation",
      "submitted",
      "attendance",
    ]);
  });

  it("omits attendance eligibility check when QR attendance is not required", () => {
    const checks = eligibilityChecks(t as never, { allowMultipleJoins: false }, false);

    expect(checks.map((check) => check.id)).toEqual([
      "participation",
      "submitted",
    ]);
  });
});


const fakeScreenStream = (displaySurface: string): MediaStream => {
  const track = {
    kind: "video",
    readyState: "live",
    enabled: true,
    muted: false,
    getSettings: () => ({ displaySurface }),
    addEventListener: () => {},
    removeEventListener: () => {},
    stop: () => {},
  };
  return {
    active: true,
    getTracks: () => [track],
    getVideoTracks: () => [track],
    getAudioTracks: () => [],
  } as unknown as MediaStream;
};

describe("runStartPreflightValidation observation", () => {
  beforeEach(() => {
    mockWebglRenderer("Apple M2");
  });

  afterEach(() => {
    clearPrecheckScreenShareHandoff(true);
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: null,
    });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const baseOptions = {
    requireScreenShare: false,
    requireSingleMonitor: false,
    requireWebcam: false,
  };

  const enterFullscreen = () =>
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: document.createElement("div"),
    });

  it("reports what it observed on the happy path", async () => {
    enterFullscreen();
    setPrecheckScreenShareHandoff(fakeScreenStream("monitor"));

    const { failure, observation } = await runStartPreflightValidation(t as never, {
      ...baseOptions,
      requireScreenShare: true,
    });

    expect(failure).toBeNull();
    expect(observation.display_surface).toBe("monitor");
    expect(observation.fullscreen).toBe(true);
  });

  it("rejects a DOM fullscreen element when the browser still reports windowed mode", async () => {
    enterFullscreen();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(display-mode: browser)" }));
    const { failure, observation } = await runStartPreflightValidation(t as never, baseOptions);
    expect(failure?.checkId).toBe("fullscreen");
    expect(observation.fullscreen).toBe(false);
  });

  it("accepts native fullscreen with space reserved for the macOS menu bar", async () => {
    enterFullscreen();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(display-mode: fullscreen)" }));
    vi.stubGlobal("screen", { width: 1352, height: 878 });
    vi.stubGlobal("outerHeight", 848);
    const { failure, observation } = await runStartPreflightValidation(t as never, baseOptions);
    expect(failure).toBeNull();
    expect(observation.fullscreen).toBe(true);
  });

  it("refuses to start outside fullscreen", async () => {
    const { failure, observation } = await runStartPreflightValidation(t as never, baseOptions);

    expect(failure?.checkId).toBe("fullscreen");
    expect(observation.fullscreen).toBe(false);
  });

  it("still reports the observation when a check fails", async () => {
    setPrecheckScreenShareHandoff(fakeScreenStream("window"));

    const { failure, observation } = await runStartPreflightValidation(t as never, {
      ...baseOptions,
      requireScreenShare: true,
    });

    expect(failure?.checkId).toBe("shareScreen");
    expect(observation.display_surface).toBe("window");
  });

  it("records the fullscreen state that gated the start", async () => {
    enterFullscreen();

    const { failure, observation } = await runStartPreflightValidation(t as never, baseOptions);

    expect(failure).toBeNull();
    expect(observation.fullscreen).toBe(true);
  });
});

describe("graphics environment admission", () => {
  const options = {
    requireScreenShare: false,
    requireSingleMonitor: false,
    requireWebcam: false,
  };

  // Admission runs after the fullscreen gate, so the accepted cases need it.
  beforeEach(() => {
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: document.createElement("div"),
    });
  });

  afterEach(() => {
    clearPrecheckScreenShareHandoff(true);
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: null,
    });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    "llvmpipe (LLVM 15.0.7, 256 bits)",
    "ANGLE (Mesa, LLVMPIPE (LLVM 15.0.7, 256 bits), OpenGL 4.5)",
  ])("rejects %s at final admission even when media checks are disabled", async (renderer) => {
    mockWebglRenderer(renderer);

    const { failure } = await runStartPreflightValidation(t as never, options);

    expect(failure).toMatchObject({ checkId: "graphics" });
    expect(failure?.detail).toBeTruthy();
  });

  it("allows a hardware renderer through final admission", async () => {
    mockWebglRenderer("ANGLE (NVIDIA, NVIDIA GeForce RTX 4060, OpenGL 4.5)");

    const { failure } = await runStartPreflightValidation(t as never, options);

    expect(failure).toBeNull();
  });

  it("rejects entry when neither WebGL version can create a context", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    const { failure } = await runStartPreflightValidation(t as never, options);

    expect(failure).toMatchObject({ checkId: "graphics" });
  });

  it("allows working WebGL when privacy settings hide the GPU name", async () => {
    mockWebglRenderer("", false);

    const { failure } = await runStartPreflightValidation(t as never, options);

    expect(failure).toBeNull();
  });

  it("falls back to WebGL 1 when WebGL 2 is unavailable", async () => {
    mockWebglRenderer("Intel Iris Xe").mockReturnValueOnce(null);

    const { failure } = await runStartPreflightValidation(t as never, options);

    expect(failure).toBeNull();
  });

  it("stops the environment check before requesting screen or webcam access", async () => {
    vi.useFakeTimers();
    mockWebglRenderer("llvmpipe (LLVM 15.0.7, 256 bits)");
    let checks: CheckItem[] = createEnvironmentChecks(t as never, { requireSingleMonitor: true, requireScreenShare: true, requireWebcam: true });
    let running = false;
    const setChecks = (update: SetStateAction<CheckItem[]>) => {
      checks = typeof update === "function" ? update(checks) : update;
    };
    const requestMonitorScreenShare = vi.fn().mockResolvedValue({
      granted: false, displaySurface: null, detail: "Screen permission denied",
    });
    const requestWebcamCapture = vi.fn().mockResolvedValue({
      granted: false, detail: "Webcam permission denied",
    });
    const check = runEnvChecks({
      ...options,
      requireScreenShare: true,
      requireWebcam: true,
      t: t as never,
      checkId: "graphics",
      requestMonitorScreenShare,
      requestWebcamCapture,
      lastInteractionAt: Date.now(),
      setEnvChecks: setChecks,
      setEnvTestRunning: (update) => { running = typeof update === "function" ? update(running) : update; },
    });
    await vi.runAllTimersAsync();
    await check;

    expect(checks.find((item) => item.id === "graphics")?.status).toBe("fail");
    expect(checks.filter((item) => item.id !== "graphics").every((item) => item.status === "blocked")).toBe(true);
    expect(requestMonitorScreenShare).not.toHaveBeenCalled();
    expect(requestWebcamCapture).not.toHaveBeenCalled();
    expect(running).toBe(false);
  });

  it("invalidates previously passed checks when the renderer changes before entry", async () => {
    mockWebglRenderer("llvmpipe (LLVM 15.0.7, 256 bits)");
    let checks = createEnvironmentChecks(t as never, { requireSingleMonitor: true, requireScreenShare: true, requireWebcam: true }).map((item) => ({ ...item, status: "pass" as const })) as CheckItem[];
    const { failure } = await runStartPreflightValidation(t as never, options);
    expect(failure).not.toBeNull();
    if (!failure) return;

    applyPreflightFailureToEnvChecks(failure, (update) => {
      checks = typeof update === "function" ? update(checks) : update;
    }, () => {}, t as never);

    expect(checks.find((item) => item.id === "graphics")?.status).toBe("fail");
    expect(checks.filter((item) => item.id !== "graphics").every((item) => item.status === "blocked")).toBe(true);
  });
});

describe("grouping checks for display", () => {
  const filter = { requireScreenShare: true, requireSingleMonitor: true, requireWebcam: false };
  const row = (id: string, status: CheckItem["status"], detail?: string): CheckItem => ({
    id,
    label: id,
    status,
    detail,
  });
  it("keeps the three device checks separate in the exam record and requires all three to pass", () => {
    const checks = createEnvironmentChecks(t as never, filter);
    expect(checks.map(item => item.id)).toEqual(["graphics", "singleMonitor", "interaction", "shareScreen", "fullscreen"]);
    const passed = checks.map(item => row(item.id, "pass"));
    const grouped = groupEnvironmentChecks(passed, t as never);
    expect(grouped.map(item => item.id)).toEqual(["device", "shareScreen", "fullscreen"]);
    expect(grouped[0].status).toBe("pass");
    for (const id of ["graphics", "singleMonitor", "interaction"]) {
      for (const status of ["pending", "running", "blocked", "fail"] as const) {
        const items = passed.map(item => item.id === id ? row(id, status, "retry") : item);
        const [device] = groupEnvironmentChecks(items, t as never);
        expect(device.status).toBe(status);
        if (status === "fail" || status === "blocked") expect(device.detail).toBe("retry");
      }
    }
    expect(passed).toHaveLength(5);
  });

  it("shows the monitor permission hint until the count is available and prioritizes its failure", () => {
    const items = [row("graphics", "pass"), row("singleMonitor", "pending"), row("interaction", "pending")];
    expect(groupEnvironmentChecks(items, t as never)[0]).toMatchObject({
      status: "pending", detail: "precheck.environment.requirements.screen",
    });
    items[1] = row("singleMonitor", "fail", "second display");
    items[2] = row("interaction", "blocked", "blocked");
    expect(groupEnvironmentChecks(items, t as never)[0]).toMatchObject({ status: "fail", detail: "second display" });
  });

  it.each([
    { screens: [{}, {}], reason: "multiMonitor" },
    { screens: [], reason: "noScreenDetails" },
  ])("revokes the device pass when sharing detects $reason", async ({ screens, reason }) => {
    vi.useFakeTimers();
    vi.stubGlobal("getScreenDetails", async () => ({ screens }));
    try {
      let checks = createEnvironmentChecks(t as never, filter).map(item => row(item.id, "pass"));
      const pending = runEnvChecks({
        ...filter,
        t: ((key: string) => key) as never,
        checkId: "shareScreen",
        requestMonitorScreenShare: async () => ({ granted: true, displaySurface: "monitor", detail: "" }),
        requestWebcamCapture: vi.fn(),
        lastInteractionAt: Date.now(),
        setEnvChecks: update => { checks = typeof update === "function" ? update(checks) : update; },
        setEnvTestRunning: () => {},
      });
      await vi.runAllTimersAsync();
      await pending;
      expect(groupEnvironmentChecks(checks, t as never)).toMatchObject([
        { id: "device", status: "fail", detail: `precheck.environment.errors.${reason}` },
        { id: "shareScreen", status: "blocked" },
        { id: "fullscreen", status: "blocked" },
      ]);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("blocks fullscreen when the required camera grant fails", async () => {
    vi.useFakeTimers();
    try {
      const requirements = { ...filter, requireWebcam: true };
      let checks = createEnvironmentChecks(t as never, requirements);
      const pending = runEnvChecks({
        ...requirements,
        t: t as never,
        checkId: "webcam",
        requestMonitorScreenShare: vi.fn(),
        requestWebcamCapture: async () => ({ granted: false, detail: "denied" }),
        lastInteractionAt: Date.now(),
        setEnvChecks: update => { checks = typeof update === "function" ? update(checks) : update; },
        setEnvTestRunning: () => {},
      });
      await vi.runAllTimersAsync();
      await pending;
      expect(checks.find(item => item.id === "webcam")).toMatchObject({ status: "fail", detail: "denied" });
      expect(checks.find(item => item.id === "fullscreen")?.status).toBe("blocked");
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips only checks the monitoring plan does not require", () => {
    const checks = createEnvironmentChecks(t as never, { ...filter, requireSingleMonitor: false, requireWebcam: true });
    const rows = groupEnvironmentChecks(checks.map(item => row(item.id, "pass")), t as never);
    expect(rows.map(item => item.id)).toEqual(["device", "shareScreen", "webcam", "fullscreen"]);
    expect(rows[0].status).toBe("pass");
  });

  it("does not infer user interaction from page load or stale input", () => {
    const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
    try {
      expect(interactionError(t as never, 0)).toBe("precheck.environment.errors.interactionFailed");
      expect(interactionError(t as never, Date.now() - 31000)).toBe("precheck.environment.errors.interactionFailed");
      expect(interactionError(t as never, Date.now())).toBeUndefined();
    } finally {
      focus.mockRestore();
    }
  });

  it("merges participation and submission into one eligibility row", () => {
    const grouped = groupEligibilityChecks(
      [row("participation", "pass"), row("submitted", "pass", "no submission"), row("attendance", "fail", "check in first")],
      t as never,
    );

    expect(grouped.map((item) => item.id)).toEqual(["eligibility", "attendance"]);
    expect(grouped[0].status).toBe("pass");
    expect(grouped[1].status).toBe("fail");
  });

  it("reports the submission problem on the eligibility row", () => {
    const [eligibility] = groupEligibilityChecks(
      [row("participation", "pass"), row("submitted", "fail", "already submitted")],
      t as never,
    );

    expect(eligibility.status).toBe("fail");
    expect(eligibility.detail).toBe("already submitted");
  });
});
