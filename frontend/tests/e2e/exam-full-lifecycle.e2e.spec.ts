/**
 * 教室 → 建立紙本測驗（關閉防弊略過 precheck）→ 手動出題 → 發布/時段
 * → 學生作答交卷 → 教師批改。
 *
 * 需 ci/e2e-stack.sh 安裝的 stack + seed_e2e_data。
 */
import { expect, test } from "@playwright/test";
import { loginViaAPI } from "../helpers/auth.helper";
import { API_ENDPOINTS } from "../helpers/data.helper";
import {
  addClassroomStudentMembers,
  answerFirstPaperQuestion,
  authHeaders,
  authHeadersWithDevice,
  clickCreateContestModalPrimary,
  ensureContestPublishedWithWindow,
  getContestExamStatus,
  getMyUserId,
  prepareStudentPaperExamInProgress,
  submitPaperExamFromAnswering,
  openCreateClassroomModal,
  readCreatedClassroomId,
} from "../helpers/exam-lifecycle.helper";

test.describe("Exam full lifecycle E2E", () => {
  test.describe.configure({ mode: "serial", timeout: 180_000 });

  test("paper exam: classroom → create contest → question → student submits → teacher grades", async ({
    browser,
  }, testInfo) => {
    const recording = process.env.E2E_RECORD_VIDEO === "1";
    const context = (role: string) => browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      ...(recording ? { recordVideo: { dir: testInfo.outputPath(`${role}-recording`), size: { width: 1366, height: 768 } } } : {}),
    });
    const teacherContext = await context("teacher");
    const studentContext = await context("student");
    const teacherPage = await teacherContext.newPage();
    const studentPage = await studentContext.newPage();
    try {

    await teacherPage.goto("/", { waitUntil: "domcontentloaded" });
    await loginViaAPI(teacherPage, "teacher");

    const classBase = `e2e-life-class-${Date.now()}`;
    await openCreateClassroomModal(teacherPage);
    await teacherPage.getByRole("textbox", { name: /教室名稱|Classroom name/i }).fill(classBase);
    await teacherPage.getByRole("button", { name: /新增說明|Add description/i }).click();
    await teacherPage.getByRole("textbox", { name: /說明|Description/i }).fill("e2e full lifecycle");
    const createClassroomBtn = teacherPage
      .getByTestId("create-classroom-modal")
      .getByTestId("create-classroom-submit");
    const createClassroomResp = teacherPage.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        res.url().includes("/api/v1/classrooms/") &&
        !res.url().includes("/join/"),
      { timeout: 20000 },
    );
    await createClassroomBtn.click();
    const classroomId = await readCreatedClassroomId(await createClassroomResp);
    await expect(teacherPage).toHaveURL(new RegExp(`/classrooms/${classroomId}(?:[/?#]|$)`), {
      timeout: 20000,
    });

    await expect(teacherPage.getByRole("link", { name: "考試", exact: true })).toBeVisible({
      timeout: 15000,
    });
    await teacherPage.getByTestId("classroom-create-contest-btn").click();
    await expect(teacherPage.getByTestId("create-contest-modal")).toBeVisible({ timeout: 10000 });
    await teacherPage.getByTestId("create-contest-type-exam").click();
    await clickCreateContestModalPrimary(teacherPage);
    await clickCreateContestModalPrimary(teacherPage);

    await expect(teacherPage.getByRole("textbox", { name: /考試名稱|Exam name/i })).toBeVisible({ timeout: 10000 });
    await teacherPage.getByRole("textbox", { name: /考試名稱|Exam name/i }).fill(`e2e-life-exam-${Date.now()}`);

    // 考試模式預設關閉 → 後端 cheat_detection_enabled 為 false，學生可直接進作答頁。
    const postContest = teacherPage.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        /\/api\/v1\/classrooms\/[0-9a-f-]+\/contests\/?(\?|$)/i.test(res.url()),
      { timeout: 25000 },
    );
    await clickCreateContestModalPrimary(teacherPage);
    const post = await postContest;
    expect(post.ok(), await post.text().catch(() => "")).toBeTruthy();

    await expect(teacherPage).toHaveURL(/\/contest\/[0-9a-f-]+\/admin/i, { timeout: 25000 });
    const contestId = teacherPage.url().match(/\/contest\/([^/?#]+)/)?.[1];
    expect(contestId).toBeTruthy();

    await teacherPage.goto(
      `/classrooms/${classroomId}/contest/${contestId}/admin/compose`,
      { waitUntil: "domcontentloaded" },
    );
    await teacherPage.getByRole("button", { name: "新增題目", exact: true }).click();
    await teacherPage.getByRole("menuitem", { name: "簡答題", exact: true }).click();
    await expect(async () => {
      expect(await teacherPage.locator("[data-row-key]").count()).toBeGreaterThanOrEqual(1);
    }).toPass({ timeout: 90000 });

    await ensureContestPublishedWithWindow(teacherPage, contestId!);
    await addClassroomStudentMembers(teacherPage, classroomId!);

    await studentPage.goto("/", { waitUntil: "domcontentloaded" });
    await loginViaAPI(studentPage, "student");
    const studentUserId = await getMyUserId(studentPage);

    await prepareStudentPaperExamInProgress(studentPage, teacherPage, contestId!);

    const stHeaders = await authHeadersWithDevice(studentPage);
    await studentPage.request.post(API_ENDPOINTS.contests.examStart(contestId!), { headers: stHeaders });

    await expect
      .poll(async () => {
        const r = await studentPage.request.get(
          `/api/v1/contests/${contestId}/exam-questions/`,
          { headers: stHeaders },
        );
        if (!r.ok()) return -1;
        const body = await r.json();
        return Array.isArray(body) ? body.length : ((body as { results?: unknown[] }).results?.length ?? 0);
      }, { timeout: 60000 })
      .toBeGreaterThanOrEqual(1);

    await studentPage.goto(
      `/classrooms/${classroomId}/contest/${contestId}/solve`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(studentPage).toHaveURL(/\/solve/, { timeout: 30000 });

    await answerFirstPaperQuestion(studentPage);
    await submitPaperExamFromAnswering(studentPage, contestId!);

    await expect
      .poll(async () => getContestExamStatus(studentPage, contestId!), { timeout: 15000 })
      .toBe("submitted");

    await teacherPage.goto(
      `/classrooms/${classroomId}/contest/${contestId}/admin/grade?grading_student=${studentUserId}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(teacherPage.getByRole("textbox", { name: "評語（選填）" })).toBeVisible({
      timeout: 60000,
    });

    // 簡答題預設配分常為 5；數字鍵超過 maxScore 不會改分，勿用 "8"。
    await teacherPage.locator('input[id^="score-"]').fill("5");
    const gradeResp = teacherPage.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        res.url().includes("/exam-answers/") &&
        res.url().includes("/grade/"),
      { timeout: 20000 },
    );
    await teacherPage.getByRole("button", { name: "儲存並下一位", exact: true }).click();
    const saved = await gradeResp;
    expect(saved.ok()).toBeTruthy();
    const answerId = (await saved.json()).data.id;
    expect(answerId).toBeTruthy();

    const headers = await authHeaders(teacherPage);
    await expect
      .poll(async () => {
        const r = await teacherPage.request.get(
          `/api/v1/contests/${contestId}/exam-answers/all-answers/`,
          { headers },
        );
        if (!r.ok()) return -1;
        const rows = (await r.json()).data as { id: string; score: number | null }[];
        return Number(rows.find((row) => row.id === answerId)?.score);
      }, { timeout: 20000 })
      .toBe(5);

    } finally {
      await Promise.all([teacherContext.close(), studentContext.close()]);
      if (recording) {
        for (const [role, page] of [["teacher", teacherPage], ["student", studentPage]] as const) {
          const video = page.video();
          if (video) await testInfo.attach(`${role}-full-lifecycle`, { path: await video.path(), contentType: "video/webm" });
        }
      }
    }
  });
});
