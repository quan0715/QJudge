import { test, expect, type APIResponse, type Page } from "@playwright/test";
import { loginViaAPI, setAuthToken } from "../helpers/auth.helper";
import { API_ENDPOINTS } from "../helpers/data.helper";
import {
  addClassroomStudentMembers,
  authHeaders,
  authHeadersWithDevice,
  getContestExamStatus,
  getMyUserId,
  submitPaperExamFromAnswering,
} from "../helpers/exam-lifecycle.helper";
import { gotoExamAnsweringThroughPrecheck } from "../helpers/exam-precheck.helper";

// Integration boundary: replace only the OS display picker with a synthetic,
// changing canvas track. MediaRecorder, OPFS, IndexedDB, checkpoint delivery,
// resident processing and backend event projection are real. This is NOT proof
// of real monitor permission/capture support. No Worker controls or legacy path.
async function installSyntheticScreen(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", {
      configurable: true,
      value: async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 1280;
        canvas.height = 720;
        const context = canvas.getContext("2d")!;
        const paint = () => {
          context.fillStyle = "#16324f";
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.fillStyle = "white";
          context.font = "32px sans-serif";
          context.fillText(`Synthetic E2E monitor ${Date.now()}`, 30, 60);
        };
        paint();
        const timer = window.setInterval(paint, 200);
        const stream = canvas.captureStream(5);
        const track = stream.getVideoTracks()[0];
        const settings = track.getSettings.bind(track);
        Object.defineProperty(track, "getSettings", {
          value: () => ({ ...settings(), displaySurface: "monitor" }),
        });
        window.addEventListener("pagehide", () => {
          window.clearInterval(timer);
          stream.getTracks().forEach((item) => item.stop());
        }, { once: true });
        return stream;
      },
    });
  });
}

async function json<T>(response: APIResponse): Promise<T> {
  // Do not dump responses containing tokens or evidence URLs into test output.
  expect(response.ok(), `${new URL(response.url()).pathname}: ${response.status()}`).toBeTruthy();
  return response.json() as Promise<T>;
}

type ProjectedEvent = {
  id: string;
  user: number;
  event_type: string;
  client_occurred_at_ms: number | null;
  penalized: boolean;
  metadata: Record<string, unknown>;
};

test("resident monitored paper exam survives checkpoint outage and resets to a new attempt", async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const teacherContext = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
  const studentContext = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
  const teacher = await teacherContext.newPage();
  const student = await studentContext.newPage();
  await installSyntheticScreen(student);

  try {
    // Playwright's permission names omit window-management. Grant it through
    // Chromium in this isolated context, retaining real Screen Details checks.
    // Keep the session attached until context cleanup; detach resets overrides.
    const permissions = await studentContext.newCDPSession(student);
    const { targetInfo } = await permissions.send("Target.getTargetInfo");
    expect(targetInfo.browserContextId).toBeTruthy();
    await permissions.send("Browser.setPermission", {
      permission: { name: "window-management" },
      setting: "granted",
      origin: new URL(testInfo.project.use.baseURL!).origin,
      browserContextId: targetInfo.browserContextId,
    });
    await loginViaAPI(teacher, "teacher");
    // A failed monitored attempt intentionally blocks cross-device login.
    // Register an isolated student instead of resetting another run's records.
    const username = `resident_${Date.now()}_${testInfo.workerIndex}`;
    const password = `Resident-E2E-${crypto.randomUUID()}`;
    const registered = await json<{ data: { access_token: string; user: unknown } }>(await student.request.post(API_ENDPOINTS.auth.register, {
      data: { username, email: `${username}@example.com`, password, password_confirm: password },
    }));
    const registrationHeaders = { Authorization: `Bearer ${registered.data.access_token}` };
    await json(await student.request.patch("/api/v1/users/me/preferences", {
      headers: registrationHeaders, data: { profile: { display_name: username }, onboarding_completed_at: new Date().toISOString() },
    }));
    const currentStudent = await json<{ data: unknown }>(await student.request.get(API_ENDPOINTS.users.me, { headers: registrationHeaders }));
    await student.goto("/", { waitUntil: "domcontentloaded" });
    await setAuthToken(student, registered.data.access_token);
    await student.evaluate((user) => localStorage.setItem("user", JSON.stringify(user)), currentStudent.data);
    const teacherHeaders = await authHeaders(teacher);
    const studentHeaders = await authHeadersWithDevice(student);
    const studentId = await getMyUserId(student);
    const label = `Resident E2E ${Date.now()}-${testInfo.workerIndex}`;
    const { data: classroom } = await json<{ data: { uuid: string } }>(await teacher.request.post("/api/v1/classrooms/", {
      headers: teacherHeaders, data: { name: label, description: "Dedicated resident integration fixture" },
    }));
    expect(classroom.uuid).toBeTruthy();
    await addClassroomStudentMembers(teacher, classroom.uuid, [username]);
    const { data: created } = await json<{ data: { contest_id: string } }>(await teacher.request.post(`/api/v1/classrooms/${classroom.uuid}/contests/`, {
      headers: teacherHeaders,
      data: { name: label, contest_type: "paper_exam", cheat_detection_enabled: true, attendance_check_enabled: false },
    }));
    const contestId = created.contest_id;
    expect(contestId).toBeTruthy();
    const contestPath = API_ENDPOINTS.contests.detail(contestId);
    const question = await json<{ id: string }>(await teacher.request.post(`/api/v1/contests/${contestId}/exam-questions/`, {
      headers: teacherHeaders,
      data: { question_type: "short_answer", prompt: "Describe why answers must survive monitoring outages.", correct_answer: "student safety", score: 5 },
    }));
    const startsAt = Date.now() + 15_000;
    const endsAt = startsAt + 20 * 60_000;
    await json(await teacher.request.patch(contestPath, {
      headers: teacherHeaders,
      data: {
        status: "published", start_time: new Date(startsAt).toISOString(), end_time: new Date(endsAt).toISOString(),
        cheat_detection_enabled: true,
        webcam_required: false,
      },
    }));
    // Keep unique fixtures for failed-run inspection; never reset shared exams.
    await testInfo.attach("resident-fixture", { body: JSON.stringify({ classroomId: classroom.uuid, contestId, startsAt }), contentType: "application/json" });
    // Classroom membership establishes eligibility; precheck's exam/start
    // creates the attempt. There is no separate contest entry API.
    await expect.poll(() => Date.now() >= startsAt, { timeout: 20_000 }).toBe(true);

    const checkpointPath = `/api/v1/contests/${contestId}/exam/integrity/checkpoints/`;
    const isCheckpoint = (url: URL) => url.pathname === checkpointPath;
    const attempts = new Set<string>();
    const completedAttempts = new Set<string>();
    student.on("response", async (response) => {
      if (!isCheckpoint(new URL(response.url())) || !response.ok()) return;
      try {
        const scope = response.request().postDataJSON()?.upload_scope;
        const body = await response.json();
        if (scope?.attempt_id) {
          attempts.add(scope.attempt_id);
          if (body.upload_status === "complete") completedAttempts.add(scope.attempt_id);
        }
      } catch { /* A canceled response during navigation is not an ACK. */ }
    });
    // The events endpoint allows 30 requests/minute per teacher. Pace every
    // read, including snapshots between polls, rather than only poll intervals.
    let nextEventsReadAt = 0;
    const studentEvents = async () => {
      const waitMs = nextEventsReadAt - Date.now();
      if (waitMs > 0) await teacher.waitForTimeout(waitMs);
      const readEvents = () => teacher.request.get(`/api/v1/contests/${contestId}/exam/events/`, { headers: teacherHeaders });
      let response = await readEvents();
      // Other tests/retries use the same teacher; honor any existing throttle
      // window once, then retain the normal HTTP assertion on the retry.
      if (response.status() === 429) {
        await teacher.waitForTimeout(Number(response.headers()["retry-after"] ?? 60) * 1000);
        response = await readEvents();
      }
      nextEventsReadAt = Date.now() + 3000;
      const body = await json<{ events: ProjectedEvent[] }>(response);
      return body.events.filter((event) => String(event.user) === studentId);
    };
    const clipboardEvents = async () => (await studentEvents()).filter((event) => event.event_type === "clipboard_action");
    type OpenAnswer = { document?: { nodes: Array<{ children: Array<{ text?: string }> }> } };
    const savedAnswer = async () => {
      const { data: answers } = await json<{ data: Array<{ question_id: string; answer: OpenAnswer }> }>(await student.request.get(`/api/v1/contests/${contestId}/exam-answers/my-answers/`, { headers: studentHeaders }));
      const document = answers.find((answer) => String(answer.question_id) === String(question.id))?.answer.document;
      return document?.nodes.map((node) => node.children.map((child) => child.text ?? "").join("")).join("\n");
    };
    const scratch = await studentContext.newPage();
    await scratch.setContent('<textarea aria-label="Text from outside the exam"></textarea>');
    const outsideInput = scratch.getByRole("textbox");
    await student.bringToFront();
    await gotoExamAnsweringThroughPrecheck(student, contestId);
    // Open answers are a rich editor; its textbox sits inside the answer-input wrapper.
    const input = student.getByTestId(`exam-answer-input-${question.id}`).getByRole("textbox");
    const firstAnswer = "Student answers remain independent of monitoring delivery.";
    await input.fill(firstAnswer);
    await input.blur();
    await expect.poll(savedAnswer, { timeout: 20_000 }).toBe(firstAnswer);
    const pasteUnmatched = async (text: string) => {
      await scratch.bringToFront();
      await outsideInput.fill(text);
      await outsideInput.press("ControlOrMeta+A");
      await outsideInput.press("ControlOrMeta+C");
      await student.bringToFront();
      await input.focus();
      await input.press("ControlOrMeta+A");
      await input.press("ControlOrMeta+V");
      await expect(input).toHaveText(text);
    };
    await input.click({ button: "right" });
    await input.press("ControlOrMeta+A");
    await input.press("ControlOrMeta+C");
    await input.press("Backspace");
    await input.press("ControlOrMeta+V");
    await expect(input).toHaveText(firstAnswer);
    await input.press("ControlOrMeta+A");
    await input.press("ControlOrMeta+X");
    await expect(input).toHaveText("");
    await input.press("ControlOrMeta+V");
    await expect(input).toHaveText(firstAnswer);
    const beforeUnmatchedPaste = await student.evaluate(() => Date.now());
    await pasteUnmatched("Unmatched clipboard fixture.");
    await expect.poll(async () => (await clipboardEvents()).length, { timeout: 45_000 }).toBe(1);
    const [pasteEvent] = await clipboardEvents();
    expect(pasteEvent.client_occurred_at_ms).toBeGreaterThanOrEqual(beforeUnmatchedPaste);
    expect(pasteEvent.penalized).toBe(false);
    expect(pasteEvent.metadata).toMatchObject({ action: "paste", matched_local_copy: false });
    expect(pasteEvent.metadata).not.toHaveProperty("content");
    expect(pasteEvent.metadata).not.toHaveProperty("sha256");
    await input.fill(firstAnswer);
    await input.blur();
    await expect.poll(savedAnswer).toBe(firstAnswer);
    const firstEventIds = new Set((await clipboardEvents()).map((event) => event.id));
    await expect.poll(() => attempts.size, { timeout: 20_000 }).toBe(1);
    const firstAttempt = [...attempts][0];

    await json(await teacher.request.patch(contestPath, { headers: teacherHeaders, data: { end_time: new Date(endsAt + 10 * 60_000).toISOString() } }));
    await expect(input).toHaveText(firstAnswer);
    await expect.poll(savedAnswer).toBe(firstAnswer);

    let blockedCheckpoints = 0;
    await student.route(isCheckpoint, async (route) => {
      blockedCheckpoints += 1;
      await route.abort("connectionfailed");
    });
    await expect.poll(() => blockedCheckpoints, { timeout: 20_000 }).toBeGreaterThan(0);
    const finalAnswer = `${firstAnswer} Saved and submitted during an outage.`;
    await input.fill(finalAnswer);
    await input.blur();
    await expect.poll(savedAnswer, { timeout: 20_000 }).toBe(finalAnswer);
    await submitPaperExamFromAnswering(student, contestId);
    await expect.poll(() => getContestExamStatus(student, contestId)).toBe("submitted");
    await expect.poll(savedAnswer).toBe(finalAnswer);
    await student.unroute(isCheckpoint);
    await expect.poll(() => completedAttempts.has(firstAttempt), { timeout: 90_000 }).toBe(true);
    const firstAttemptEvents = await studentEvents();
    expect(firstAttemptEvents.filter(event => event.event_type === "forbidden_action")).toHaveLength(0);
    expect(firstAttemptEvents.filter(event => event.event_type === "clipboard_action")
      .map(event => event.id)).toEqual([pasteEvent.id]);
    const previousEventIds = new Set(firstAttemptEvents.map(event => event.id));

    await json(await teacher.request.post(`/api/v1/contests/${contestId}/participants/reset_exam_record/`, {
      headers: teacherHeaders, data: { user_id: Number(studentId) },
    }));
    await gotoExamAnsweringThroughPrecheck(student, contestId);
    // A transient solve URL is not admission if a stale snapshot clears the gate.
    await expect(input).toBeVisible();
    await expect.poll(async () => (await studentEvents()).some((event) =>
      event.event_type === "exam_entered" && !previousEventIds.has(event.id)), { timeout: 45_000 }).toBe(true);
    await expect.poll(() => getContestExamStatus(student, contestId)).toBe("in_progress");
    expect((await studentEvents()).filter((event) => !previousEventIds.has(event.id) && event.penalized)).toEqual([]);
    await expect(input).toHaveText("");
    await pasteUnmatched("A genuinely new attempt after explicit teacher reset.");
    await expect.poll(async () => (await clipboardEvents()).some((event) => !firstEventIds.has(event.id)), { timeout: 45_000 }).toBe(true);
    await expect.poll(() => [...attempts].some((attempt) => attempt !== firstAttempt), { timeout: 20_000 }).toBe(true);
    // Finish the second attempt too, so this test leaves no student mid-exam.
    await input.blur();
    await submitPaperExamFromAnswering(student, contestId);
    await expect.poll(() => getContestExamStatus(student, contestId)).toBe("submitted");
    await expect.poll(() => [...attempts].filter((attempt) => attempt !== firstAttempt).every((attempt) => completedAttempts.has(attempt)), { timeout: 90_000 }).toBe(true);
    // An unmatched paste is informational.
    // It must not resurrect the previous attempt's connectivity deadline.
    expect((await studentEvents()).filter((event) => !previousEventIds.has(event.id) &&
      event.event_type === "connectivity_timeout" && event.penalized)).toEqual([]);
  } catch (error) {
    // These isolated contexts are not the built-in page fixture, so retain the
    // concrete student UI explicitly when a lifecycle assertion fails.
    if (!student.isClosed()) {
      await testInfo.attach("student-failure", { body: await student.screenshot(), contentType: "image/png" });
      await testInfo.attach("student-ui", { body: await student.locator("body").ariaSnapshot(), contentType: "text/plain" });
    }
    throw error;
  } finally {
    await studentContext.close();
    await teacherContext.close();
  }
});
