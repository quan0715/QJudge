import { expect, type Page, type Response } from "@playwright/test";
import { API_ENDPOINTS, TEST_USERS } from "./data.helper";

const DEVICE_ID_STORAGE_KEY = "qjudge.device_id.v1";

/** 與 `http.client` 一致，確保 Playwright `page.request` 與瀏覽器 axios 使用同一 X-Device-Id（避免 exam start 用 unknown-device、作答頁請求 409）。 */
export async function ensureClientDeviceId(page: Page): Promise<string> {
  return await page.evaluate((key) => {
    let id = localStorage.getItem(key);
    if (!id) {
      id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(key, id);
    }
    return id;
  }, DEVICE_ID_STORAGE_KEY);
}

export async function authHeaders(page: Page): Promise<Record<string, string>> {
  const token = await page.evaluate(() => localStorage.getItem("token"));
  expect(token).toBeTruthy();
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

export async function authHeadersWithDevice(page: Page): Promise<Record<string, string>> {
  const base = await authHeaders(page);
  const deviceId = await ensureClientDeviceId(page);
  return { ...base, "X-Device-Id": deviceId };
}

export async function getContestExamStatus(page: Page, contestId: string): Promise<string | undefined> {
  const headers = await authHeaders(page);
  const resp = await page.request.get(API_ENDPOINTS.contests.detail(contestId), { headers });
  expect(resp.ok()).toBeTruthy();
  const data = await resp.json();
  return data?.exam_status;
}

export async function getMyUserId(page: Page): Promise<string> {
  const headers = await authHeaders(page);
  const resp = await page.request.get(API_ENDPOINTS.users.me, { headers });
  expect(resp.ok()).toBeTruthy();
  const data = await resp.json();
  const id = data?.data?.id ?? data?.id;
  expect(id).toBeTruthy();
  return String(id);
}

/** 發布競賽並設定為「已開考、尚未結束」視窗（與 exam-anticheat 一致）。 */
export async function ensureContestPublishedWithWindow(
  teacherPage: Page,
  contestId: string,
): Promise<void> {
  const headers = await authHeaders(teacherPage);
  const now = Date.now();
  const startAt = new Date(now - 60 * 60 * 1000).toISOString();
  const endAt = new Date(now + 6 * 60 * 60 * 1000).toISOString();
  const resp = await teacherPage.request.patch(API_ENDPOINTS.contests.detail(contestId), {
    headers,
    data: {
      status: "published",
      start_time: startAt,
      end_time: endAt,
    },
  });
  expect(resp.ok(), await resp.text().catch(() => "")).toBeTruthy();
}

export async function addClassroomStudentMembers(
  teacherPage: Page,
  classroomId: string,
  usernames: string[] = [TEST_USERS.student.username],
): Promise<void> {
  const headers = await authHeaders(teacherPage);
  const resp = await teacherPage.request.post(`/api/v1/classrooms/${classroomId}/members/`, {
    headers,
    data: { usernames, role: "student" },
  });
  expect(resp.ok(), await resp.text().catch(() => "")).toBeTruthy();
}

/**
 * 無防弊／紙本測驗：清掉前次作答紀錄、解鎖後開始作答。
 * 沒有報名步驟：學生須是競賽所屬教室的成員，第一次 exam/start 才建立作答紀錄。
 */
export async function prepareStudentPaperExamInProgress(
  studentPage: Page,
  teacherPage: Page,
  contestId: string,
): Promise<void> {
  const headers = await authHeadersWithDevice(studentPage);
  const teacherHeaders = await authHeaders(teacherPage);
  const userId = await getMyUserId(studentPage);

  // 以下教師操作只在重跑（已有作答紀錄）時有作用；首次執行尚無紀錄，回應忽略。
  await teacherPage.request
    .post(`/api/v1/contests/${contestId}/participants/reset_exam_record/`, {
      headers: teacherHeaders,
      data: { user_id: Number(userId) },
    })
    .catch(() => null);
  await teacherPage.request
    .post(`/api/v1/contests/${contestId}/reopen_exam/`, {
      headers: teacherHeaders,
      data: { user_id: Number(userId) },
    })
    .catch(() => null);
  await teacherPage.request
    .post(`/api/v1/contests/${contestId}/unlock_participant/`, {
      headers: teacherHeaders,
      data: { user_id: Number(userId) },
    })
    .catch(() => null);

  let ready = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    await studentPage.request.post(API_ENDPOINTS.contests.examStart(contestId), { headers });
    const status = await getContestExamStatus(studentPage, contestId);
    if (status === "in_progress") {
      ready = true;
      break;
    }
    await teacherPage.request
      .post(`/api/v1/contests/${contestId}/unlock_participant/`, {
        headers: teacherHeaders,
        data: { user_id: Number(userId) },
      })
      .catch(() => null);
    await studentPage.waitForTimeout(400);
  }
  expect(ready, "student exam_status should become in_progress").toBeTruthy();
  // 保留 active session：最後再 clear 會讓部分環境下後續 GET exam-questions 與頁面載入不一致。
}

/** 與 exam-anticheat 相同：填第一題（選擇／文字／選項）。 */
export async function answerFirstPaperQuestion(studentPage: Page): Promise<void> {
  await studentPage
    .getByText("作答區")
    .first()
    .waitFor({ state: "visible", timeout: 15000 })
    .catch(() => {});

  const optionLabel = studentPage.getByText(/^[A-D]\.\s/).first();
  if (await optionLabel.isVisible().catch(() => false)) {
    await optionLabel.click();
    return;
  }

  // Open answers are a rich editor; its textbox sits inside the answer-input wrapper.
  const textInputs = studentPage.locator("[data-testid^='exam-answer-input-']").getByRole("textbox");
  for (let i = 0; i < (await textInputs.count()); i++) {
    const input = textInputs.nth(i);
    if (await input.isVisible()) {
      await input.fill("E2E lifecycle short answer");
      await input.blur();
      return;
    }
  }

  const options = studentPage.locator("[data-testid^='exam-answer-option-']");
  for (let i = 0; i < (await options.count()); i++) {
    const option = options.nth(i);
    if (await option.isVisible()) {
      await option.click();
      return;
    }
  }

  const radios = studentPage.getByRole("radio");
  if ((await radios.count()) > 0) {
    await radios.first().click({ force: true });
  }
}

export async function submitPaperExamFromAnswering(studentPage: Page, contestId: string): Promise<void> {
  const openSubmit = studentPage.getByRole("button", { name: "交卷", exact: true });
  await expect(openSubmit).toBeEnabled({ timeout: 15000 });
  await openSubmit.click();

  const review = studentPage.getByRole("dialog", { name: "交卷", exact: true });
  await expect(review).toBeVisible({ timeout: 15000 });
  await review.getByRole("button", { name: "確定交卷", exact: true }).click();

  await studentPage.waitForURL(new RegExp(`/classrooms/[^/]+/contest/${contestId}/submitted(/)?(\\?.*)?$`), {
    timeout: 25000,
  });
  await expect(studentPage.getByRole("heading", { name: "交卷成功", exact: true })).toBeVisible();
  const feedback = studentPage.getByRole("radiogroup", { name: "這次的作答體驗如何？" });
  await expect(feedback).toBeVisible();
  await expect(feedback.getByRole("radio")).toHaveCount(5);
}

/** CreateContestModal：主按鈕（下一步 / 建立）。以 dialog 為範圍，避免 data-testid 節點未包住 footer。 */
export async function clickCreateContestModalPrimary(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const primary = dialog.getByRole("button", { name: /^(下一步|新增|Next|Create)$/ });
  await expect(primary).toBeEnabled({ timeout: 8000 });
  await primary.click();
}

/**
 * Opens CreateClassroomModal from the header classroom switcher. `/classrooms`
 * may still redirect to the last classroom, which closes the panel, so the
 * open is retried until the create entry shows.
 */
export async function openCreateClassroomModal(page: Page): Promise<void> {
  await page.goto("/classrooms");
  // Let the landing settle: a classroom it redirected to, or the empty state.
  await expect
    .poll(
      async () =>
        /^\/classrooms\/[^/]+$/.test(new URL(page.url()).pathname) ||
        (await page.getByText("尚未加入任何教室").isVisible()),
      { timeout: 15000 },
    )
    .toBe(true);
  const trigger = page.getByTestId("classroom-switcher-trigger");
  const createEntry = page.getByTestId("classroom-switcher-create");
  await expect(trigger).toBeVisible({ timeout: 15000 });
  await expect(async () => {
    if (!(await createEntry.isVisible())) await trigger.click();
    await expect(createEntry).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15000 });
  await createEntry.click();
  await expect(page.getByRole("textbox", { name: /教室名稱|Classroom name/i })).toBeVisible();
}

/** The id from a classroom create response; the landing may already sit on another classroom. */
export async function readCreatedClassroomId(response: Response): Promise<string> {
  const body = await response.json();
  const payload = body.data ?? body;
  const id = (payload.uuid ?? payload.id) as string | number | undefined;
  expect(id, "created classroom id").toBeTruthy();
  return String(id!);
}
