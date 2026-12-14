/**
 * 教室詳情 → CreateContestModal：建立紙本測驗與程式競賽。
 * 需 ci/e2e-stack.sh 安裝的 stack + seed_e2e_data（teacher）。
 */
import { expect, test } from "@playwright/test";
import { clearAuth, loginViaAPI } from "../helpers/auth.helper";
import {
  clickCreateContestModalPrimary,
  openCreateClassroomModal,
  readCreatedClassroomId,
} from "../helpers/exam-lifecycle.helper";

async function createClassroomAndOpen(page: import("@playwright/test").Page): Promise<void> {
  const name = `e2e-contest-class-${Date.now()}`;
  await openCreateClassroomModal(page);
  await page.getByRole("textbox", { name: /教室名稱|Classroom name/i }).fill(name);
  await page.getByRole("button", { name: /新增說明|Add description/i }).click();
  await page.getByRole("textbox", { name: /說明|Description/i }).fill("e2e contest create");
  const createClassroomBtn = page
    .getByTestId("create-classroom-modal")
    .getByTestId("create-classroom-submit");
  const createClassroomResp = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      res.url().includes("/api/v1/classrooms/") &&
      !res.url().includes("/join/"),
    { timeout: 20000 },
  );
  await createClassroomBtn.click();
  const created = await createClassroomResp;
  expect(created.ok(), await created.text().catch(() => "")).toBeTruthy();
  const classroomId = await readCreatedClassroomId(created);
  await expect(page).toHaveURL(new RegExp(`/classrooms/${classroomId}(?:[/?#]|$)`), { timeout: 20000 });
  await expect(page.getByRole("link", { name: "考試", exact: true })).toBeVisible({ timeout: 15000 });
}

test.describe("Contest create E2E", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await clearAuth(page);
    await loginViaAPI(page, "teacher");
  });

  test("create paper exam (bound to classroom)", async ({ page }) => {
    await createClassroomAndOpen(page);

    await page.getByTestId("classroom-create-contest-btn").click();
    await expect(page.getByTestId("create-contest-modal")).toBeVisible({ timeout: 10000 });

    await page.getByTestId("create-contest-type-exam").click();
    await clickCreateContestModalPrimary(page);
    await clickCreateContestModalPrimary(page);

    await expect(page.getByRole("textbox", { name: /考試名稱|Exam name/i })).toBeVisible({ timeout: 10000 });
    await page.getByRole("textbox", { name: /考試名稱|Exam name/i }).fill(`e2e-paper-${Date.now()}`);

    const postContest = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        /\/api\/v1\/classrooms\/[0-9a-f-]+\/contests\/?(\?|$)/i.test(res.url()),
      { timeout: 25000 },
    );
    await clickCreateContestModalPrimary(page);
    const post = await postContest;
    expect(post.ok(), await post.text().catch(() => "")).toBeTruthy();

    await expect(page).toHaveURL(/\/contest\/[0-9a-f-]+\/admin/i, { timeout: 25000 });
  });

  test("create coding contest (bound to classroom)", async ({ page }) => {
    await createClassroomAndOpen(page);

    await page.getByTestId("classroom-create-contest-btn").click();
    await expect(page.getByTestId("create-contest-modal")).toBeVisible({ timeout: 10000 });

    await page.getByTestId("create-contest-type-coding").click();
    await clickCreateContestModalPrimary(page);
    await page.getByTestId("create-contest-sync").click();
    await clickCreateContestModalPrimary(page);

    await expect(page.getByRole("textbox", { name: /考試名稱|Exam name/i })).toBeVisible({ timeout: 10000 });
    await page.getByRole("textbox", { name: /考試名稱|Exam name/i }).fill(`e2e-coding-${Date.now()}`);

    const postContest = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        /\/api\/v1\/classrooms\/[0-9a-f-]+\/contests\/?(\?|$)/i.test(res.url()),
      { timeout: 25000 },
    );
    await clickCreateContestModalPrimary(page);
    const post = await postContest;
    expect(post.ok(), await post.text().catch(() => "")).toBeTruthy();

    await expect(page).toHaveURL(/\/contest\/[0-9a-f-]+\/admin/i, { timeout: 25000 });
  });
});

test("create an individual monitored coding exam and reopen its settings", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await clearAuth(page);
  await loginViaAPI(page, "teacher");
  await createClassroomAndOpen(page);
  await page.getByTestId("classroom-create-contest-btn").click();
  const initialViewport = page.viewportSize();
  await page.setViewportSize({ width: 375, height: 812 });
  const dimensions = (id: string) => page.getByTestId(`create-contest-${id}`).evaluate((card) => {
    const icon = card.querySelector("svg")!;
    return [card.offsetWidth, card.offsetHeight, icon.clientWidth, icon.clientHeight];
  });
  await page.getByTestId("create-contest-type-coding").click();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const format = await dimensions("type-coding");
  expect(format.slice(2)).toEqual([24, 24]);
  expect(await dimensions("type-exam")).toEqual(format);
  await clickCreateContestModalPrimary(page);
  await page.getByTestId("create-contest-async").click();
  expect(await dimensions("sync")).toEqual(format);
  expect(await dimensions("async")).toEqual(format);
  if (initialViewport) await page.setViewportSize(initialViewport);
  const modal = page.getByTestId("create-contest-modal");
  await expect(modal.getByTestId("create-contest-type-exam")).toHaveCount(0);
  await modal.getByRole("button", { name: "自訂" }).click();
  await modal.getByRole("spinbutton").fill("75");
  await clickCreateContestModalPrimary(page);
  await modal.getByRole("textbox", { name: /考試名稱|Exam name/i }).fill("上機複習考");
  await modal.getByRole("switch").click();
  const created = page.waitForResponse(r => r.request().method() === "POST" && /classrooms\/[^/]+\/contests\/$/.test(r.url()));
  await clickCreateContestModalPrimary(page);
  const response = await created;
  expect(response.ok()).toBeTruthy();
  expect(response.request().postDataJSON()).toMatchObject({
    contest_type: "coding", individual_duration_minutes: 75, cheat_detection_enabled: true,
  });
  await expect(page).toHaveURL(/\/contest\/[0-9a-f-]+\/admin/i);
  await page.goto(page.url().split("/admin")[0] + "/admin/publish?tab=settings");
  await expect(page.getByRole("spinbutton", { name: /每人作答時間/ })).toHaveValue("75");
});
