import { expect, type Page } from "@playwright/test";
import { API_ENDPOINTS } from "./data.helper";

async function authHeaders(page: Page) {
  const token = await page.evaluate(() => localStorage.getItem("token"));
  expect(token).toBeTruthy();
  return { Authorization: `Bearer ${token}` };
}

export async function getContestClassroomId(
  page: Page,
  contestId: string
): Promise<string> {
  const headers = await authHeaders(page);
  const resp = await page.request.get(API_ENDPOINTS.contests.detail(contestId), {
    headers,
  });
  expect(resp.ok()).toBeTruthy();
  const data = await resp.json();
  const classroomId =
    data?.bound_classroom_id ??
    data?.boundClassroomId ??
    data?.data?.bound_classroom_id ??
    data?.data?.boundClassroomId;
  expect(classroomId).toBeTruthy();
  return String(classroomId);
}

export async function runPrecheckToAnswering(page: Page): Promise<void> {
  const step1Next = page.getByTestId("precheck-step1-next-btn");
  const step2Primary = page.getByTestId("precheck-step2-primary-btn");
  await expect(step1Next.or(step2Primary)).toBeVisible();
  if (await step1Next.isVisible()) await step1Next.click();

  const step2Next = page.getByTestId("precheck-step2-next-btn");
  for (let index = 0; index < 6 && !(await step2Next.isVisible()); index++) {
    const action = await step2Primary.innerText();
    await step2Primary.click();
    await expect(step2Primary.or(step2Next)).toBeEnabled();
    await expect(step2Primary.or(step2Next)).not.toHaveText(action);
  }
  await step2Next.click();

  const startBtn = page.getByTestId("precheck-confirm-start-btn");
  await expect(startBtn).toBeVisible({ timeout: 10000 });
  await expect(startBtn).toBeEnabled({ timeout: 10000 });
  await startBtn.click();
  await page.getByRole("button", { name: "直接開始", exact: true }).click();

  await page.waitForURL(/\/classrooms\/[^/]+\/contest\/[^/]+\/solve(?:\/|$)/, {
    timeout: 20000,
  });
}

export async function gotoExamAnsweringThroughPrecheck(
  page: Page,
  contestId: string
): Promise<void> {
  const classroomId = await getContestClassroomId(page, contestId);
  await page.goto(`/classrooms/${classroomId}/contest/${contestId}/exam-precheck`, { waitUntil: "domcontentloaded" });
  // Runtime/checkpoint polling is expected to continue throughout an exam.
  // The next helper waits for the actual precheck controls, not network silence.
  await runPrecheckToAnswering(page);
}
