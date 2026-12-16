import { expect, test, type APIResponse, type Page } from "@playwright/test";
import { TEST_USERS } from "../helpers/data.helper";

const SOLUTION = '#include <iostream>\nint main() { long long a, b; std::cin >> a >> b; std::cout << a + b << "\\n"; }';

async function json(response: APIResponse) {
  expect(response.ok(), `${response.url()}: ${response.status()} ${await response.text()}`).toBeTruthy();
  return response.json();
}

// Monaco follows the configured browser user agent, which can differ from the host OS.
async function enterCode(page: Page, code: string) {
  await expect(page.getByRole("textbox", { name: /Editor content/ })).toBeAttached();
  await page.locator(".monaco-editor").click({ position: { x: 150, y: 20 } });
  const modifier = await page.evaluate(() => /Macintosh/.test(navigator.userAgent) ? "Meta" : "Control");
  await page.keyboard.press(`${modifier}+a`);
  await page.keyboard.press("Backspace");
  await expect(page.locator(".monaco-editor")).not.toContainText("#include");
  await page.keyboard.insertText(code);
}

test("coding exam: sample run, custom input run, and formal submission use the real judge", async ({ page: classroomPage, playwright, browser }, testInfo) => {
  test.setTimeout(300_000);
  let teacher = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
  let classroomId: string | undefined;
  let contestId: string | undefined;
  try {
    await json(await teacher.post("/api/v1/auth/login/password", {
      data: { identifier: TEST_USERS.teacher.email, password: TEST_USERS.teacher.password },
    }));
    const state = await teacher.storageState();
    const csrf = state.cookies.find(cookie => cookie.name === "csrftoken")?.value;
    expect(csrf).toBeTruthy();
    await teacher.dispose();
    teacher = await playwright.request.newContext({
      baseURL: testInfo.project.use.baseURL,
      storageState: state,
      extraHTTPHeaders: { "X-CSRFToken": csrf! },
    });
    const classroom = await json(await teacher.post("/api/v1/classrooms/", {
      data: { name: `Coding judge E2E ${testInfo.testId}-${testInfo.retry}-${Date.now()}` },
    }));
    classroomId = classroom.data.uuid;
    await json(await teacher.post(`/api/v1/classrooms/${classroomId}/members/`, {
      data: { usernames: [TEST_USERS.student.username], role: "student" },
    }));
    const bound = await json(await teacher.post(`/api/v1/classrooms/${classroomId}/contests/`, {
      data: { name: "Coding submission E2E", contest_type: "coding", cheat_detection_enabled: false },
    }));
    contestId = bound.data.contest_id;
    expect(contestId).toBeTruthy();
    const problem = await json(await teacher.post(`/api/v1/contests/${contestId}/problems/`, {
      data: {
        title: "Sum two integers", description: "Read two integers and print their sum.",
        time_limit: 1000, memory_limit: 256,
        language_configs: [{ language: "cpp", is_enabled: true, template_code: "", order: 0 }],
        test_cases: [
          { input_data: "1 2\n", output_data: "3\n", is_sample: true, is_hidden: false, weight_percent: 50, order: 0 },
          { input_data: "100000 -42\n", output_data: "99958\n", is_sample: false, is_hidden: true, weight_percent: 50, order: 1 },
        ],
      },
    }));
    await test.step("Teacher rehearses the draft with the same solver before publication", async () => {
      const trial = await browser.newPage({ baseURL: testInfo.project.use.baseURL, storageState: state });
      try {
        const button = (name: string) => trial.getByRole("button", { name, exact: true });
        const api = "/api/v1/submissions/rehearsal/";
        await trial.goto("/classrooms/" + classroomId + "/contest/" + contestId + "/exam-preview/solve");
        await expect(button("提交")).toBeVisible();
        await expect(trial.getByText(/試作答|返回考試設定|退出預覽/)).toHaveCount(0);
        await enterCode(trial, SOLUTION);
        const request = trial.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === api);
        await button("提交").click();
        const row = await json(await request);
        expect(row.is_rehearsal).toBe(true);
        await expect(trial.getByText("2 / 2 · 得分 100", { exact: true })).toBeVisible({ timeout: 90_000 });
        await expect(trial.getByText("正式提交 · 計入成績", { exact: true })).toBeVisible();
        await expect(trial.getByText(/試作答/)).toHaveCount(0);
        await trial.reload();
        await button("提交紀錄").click();
        await trial.getByRole("complementary", { name: "提交紀錄" }).getByRole("button", { name: /通過.*C\+\+/ }).click();
        await expect(trial.getByRole("dialog", { name: "繳交詳情" })).toBeVisible();
        await trial.keyboard.press("Escape");
        await button("交卷").click();
        await button("確定交卷").click();
        await expect(trial.getByText("交卷成功", { exact: true })).toBeVisible();
        await expect(trial.getByText(/試作答|返回準備頁|重新體驗流程/)).toHaveCount(0);
        expect((await teacher.get("/api/v1/submissions/" + row.id + "/")).status()).toBe(404);
        expect((await json(await teacher.get("/api/v1/submissions/?contest=" + contestId))).count).toBe(0);
      } finally {
        await trial.close();
      }
    });
    await json(await teacher.patch(`/api/v1/contests/${contestId}/`, {
      data: { status: "published", start_time: new Date(Date.now() - 60_000).toISOString(), end_time: new Date(Date.now() + 3600_000).toISOString() },
    }));

    const page = await test.step("Student logs in and starts the coding exam", async () => {
      await classroomPage.goto("/login");
      await classroomPage.getByTestId("auth-login-email").fill(TEST_USERS.student.email);
      await classroomPage.getByTestId("auth-login-submit").click();
      await classroomPage.getByTestId("auth-login-password").fill(TEST_USERS.student.password);
      await classroomPage.getByTestId("auth-login-submit").click();
      await expect(classroomPage).not.toHaveURL(/\/login/);
      await classroomPage.goto(`/classrooms/${classroomId}/contest/${contestId}`);
      const popup = classroomPage.waitForEvent("popup");
      await classroomPage.getByRole("button", { name: "進入考場", exact: true }).click();
      const examPage = await popup;
      await examPage.getByRole("button", { name: "開始作答", exact: true }).click();
      await expect(examPage).toHaveURL(/\/solve/);
      await expect(examPage.getByRole("heading", { name: /^A\s*Sum two integers$/ })).toBeVisible();
      await enterCode(examPage, SOLUTION);
      return examPage;
    });

    const submissions = async () => json(await page.request.get(`/api/v1/submissions/?contest=${contestId}&problem=${problem.id}`));
    expect((await submissions()).count).toBe(0);

    await test.step("Run the public sample without creating a formal submission", async () => {
      const request = page.waitForResponse(r => r.request().method() === "POST" && r.url().includes("/test_run/"), { timeout: 15_000 });
      await page.getByRole("button", { name: "測試", exact: true }).click();
      const runResponse = await request;
      expect(runResponse.status()).toBe(202);
      expect(runResponse.request().postDataJSON()).toMatchObject({ code: SOLUTION, asynchronous: true, contest_id: contestId, custom_test_cases: [] });
      const run = await json(runResponse);
      expect(run.run_id).toBeTruthy();
      const complete = await page.waitForResponse(async response =>
        response.url().includes("/test_run_status/") &&
        (!response.ok() || (await response.json()).execution_status === "complete"),
        { timeout: 90_000 });
      const sampleResult = await json(complete);
      expect(sampleResult.status).toBe("AC");
      expect(sampleResult.results).toHaveLength(1);
      expect(sampleResult.results[0]).toMatchObject({ input: "1 2\n", output: "3", is_hidden: false });
      await expect(page.getByText("1 / 1", { exact: true })).toBeVisible({ timeout: 90_000 });
      expect((await submissions()).count).toBe(0);
    });

    await test.step("Add custom input and verify its actual output", async () => {
      await page.getByRole("tab", { name: "測資", exact: true }).click();
      await page.getByRole("button", { name: "新增測資", exact: true }).click();
      await page.getByRole("textbox", { name: "輸入", exact: true }).fill("12345 6789\n");
      await page.getByRole("textbox", { name: /^預期輸出/ }).fill("19134\n");
      const request = page.waitForResponse(r => r.request().method() === "POST" && r.url().includes("/test_run/"), { timeout: 15_000 });
      await page.getByRole("button", { name: "測試", exact: true }).click();
      const response = await request;
      expect(response.status()).toBe(202);
      expect(response.request().postDataJSON()).toMatchObject({
        code: SOLUTION, custom_test_cases: [{ input: "12345 6789\n", expected_output: "19134\n" }],
      });
      await json(response);
      const complete = await page.waitForResponse(async response =>
        response.url().includes("/test_run_status/") &&
        (!response.ok() || (await response.json()).execution_status === "complete"),
        { timeout: 90_000 });
      const customResult = await json(complete);
      expect(customResult.status).toBe("AC");
      expect(customResult.results).toHaveLength(2);
      expect(customResult.results[1]).toMatchObject({ input: "12345 6789\n", output: "19134", status: "AC" });
      await expect(page.getByText("2 / 2", { exact: true })).toBeVisible({ timeout: 90_000 });
      expect((await submissions()).count).toBe(0);
    });

    await test.step("Submit against public and hidden cases, then reopen the saved record", async () => {
      const response = page.waitForResponse(r => r.request().method() === "POST" && /\/submissions\/$/.test(new URL(r.url()).pathname));
      await page.getByRole("button", { name: "提交", exact: true }).click();
      const submitted = await json(await response);
      expect(submitted.id).toBeTruthy();
      await expect(page.getByText("2 / 2 · 得分 100", { exact: true })).toBeVisible({ timeout: 90_000 });
      const detail = await json(await page.request.get(`/api/v1/submissions/${submitted.id}/`));
      expect(detail.total_test_cases).toBe(2);
      expect(detail.results).toHaveLength(2);
      expect(detail.results.filter((result: { is_hidden: boolean }) => result.is_hidden)).toHaveLength(1);
      expect(detail.results.every((result: { status: string }) => result.status === "AC")).toBe(true);
      await expect(page.getByRole("tabpanel").getByRole("button", { name: /隱藏測資/ })).toBeDisabled();
      const records = await submissions();
      expect(records.count).toBe(1);
      expect(records.results[0]).toMatchObject({ id: submitted.id, status: "AC", score: 100 });
      await page.getByRole("button", { name: "提交紀錄", exact: true }).click();
      await expect(page.getByRole("complementary", { name: "提交紀錄" }).getByRole("button", { name: /通過.*C\+\+/ })).toHaveCount(1);
      await page.getByRole("complementary", { name: "提交紀錄" }).getByRole("button", { name: /通過.*C\+\+/ }).click();
      await expect(page.getByRole("dialog", { name: "繳交詳情" })).toBeVisible();
      await page.keyboard.press("Escape");
      await page.reload();
      await page.getByRole("button", { name: "提交紀錄", exact: true }).click();
      await expect(page.getByRole("complementary", { name: "提交紀錄" }).getByRole("button", { name: /通過.*C\+\+/ })).toHaveCount(1);
      await testInfo.attach("persisted-submission", { body: await page.screenshot(), contentType: "image/png" });
    });

    await test.step("A partially correct submission receives 50 points and survives reload", async () => {
      await enterCode(page, '#include <cstdio>\nint main(){puts("3");}');
      const response = page.waitForResponse(r => r.request().method() === "POST" && /\/submissions\/$/.test(new URL(r.url()).pathname));
      await page.getByRole("button", { name: "提交", exact: true }).click();
      const submitted = await json(await response);
      await expect.poll(async () => {
        const detail = await json(await page.request.get(`/api/v1/submissions/${submitted.id}/`));
        return { status: detail.status, score: detail.score };
      }, { timeout: 90_000 }).toEqual({ status: "WA", score: 50 });
      const detail = await json(await page.request.get(`/api/v1/submissions/${submitted.id}/`));
      expect(detail.results.map((result: { status: string }) => result.status).sort()).toEqual(["AC", "WA"]);
      expect((await submissions()).count).toBe(2);
      await page.reload();
      await page.getByRole("button", { name: "提交紀錄", exact: true }).click();
      await expect(page.getByRole("complementary", { name: "提交紀錄" }).getByRole("button", { name: /答案錯誤.*C\+\+/ })).toHaveCount(1);
      await testInfo.attach("partial-score-history", { body: await page.screenshot(), contentType: "image/png" });
    });

    await test.step("Compile errors stop the test run without adding a submission, and formal CE saves zero", async () => {
      await enterCode(page, "invalid C++ source");
      const request = page.waitForResponse(r => r.request().method() === "POST" && r.url().includes("/test_run/"));
      await page.getByRole("button", { name: "測試", exact: true }).click();
      const run = await json(await request);
      expect(run.run_id).toBeTruthy();
      const complete = await page.waitForResponse(async response =>
        response.url().includes("/test_run_status/") &&
        (!response.ok() || (await response.json()).execution_status === "complete"),
        { timeout: 90_000 });
      const result = await json(complete);
      expect(result.status).toBe("CE");
      expect(result.results).toHaveLength(1);
      expect(result.results[0].error_message).toBeTruthy();
      expect((await submissions()).count).toBe(2);

      const response = page.waitForResponse(r => r.request().method() === "POST" && /\/submissions\/$/.test(new URL(r.url()).pathname));
      await page.getByRole("button", { name: "提交", exact: true }).click();
      const submitted = await json(await response);
      await expect.poll(async () => {
        const detail = await json(await page.request.get(`/api/v1/submissions/${submitted.id}/`));
        return { status: detail.status, score: detail.score };
      }, { timeout: 90_000 }).toEqual({ status: "CE", score: 0 });
      const detail = await json(await page.request.get(`/api/v1/submissions/${submitted.id}/`));
      expect(detail.results).toHaveLength(1);
      expect(detail.error_message).toBeTruthy();
      expect((await submissions()).count).toBe(3);
      await page.reload();
      await page.getByRole("button", { name: "提交紀錄", exact: true }).click();
      await expect(page.getByRole("complementary", { name: "提交紀錄" }).getByRole("button", { name: /編譯錯誤.*C\+\+/ })).toHaveCount(1);
      await testInfo.attach("compile-error-history", { body: await page.screenshot(), contentType: "image/png" });
    });
  } finally {
    // Delete only fixtures created by this attempt, including on retries/failures.
    for (const path of [contestId && `/api/v1/contests/${contestId}/`, classroomId && `/api/v1/classrooms/${classroomId}/`]) {
      if (!path) continue;
      const response = await teacher.delete(path);
      expect.soft(response.ok(), `cleanup ${path}: ${await response.text()}`).toBeTruthy();
    }
    await teacher.dispose();
  }
});
