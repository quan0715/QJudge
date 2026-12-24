import { expect, test } from "@playwright/test";

test("fits the grid to the screen and returns from a focused student to the same page", async ({ page }) => {
  await page.route("**/api/v1/contests/fixtures/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/targets/")) return route.fulfill({ json: { targets:
      Array.from({ length: 10 }, (_, i) => ({ user_id: String(i + 4), identity: String(i + 4), sources: ["screen_share"] })),
    } });
    if (path.endsWith("/config/")) return route.fulfill({ json: { enabled: false, configured: false } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/tests/browser/fixtures/proctor-grid.html?panel");
  const tiles = page.getByRole("button", { name: /Student/ });
  await expect(tiles.first()).toBeVisible();
  const next = page.getByRole("button", { name: "下一頁" });
  const last = page.getByRole("button", { name: /Student 13/ });
  while (!(await last.isVisible()) && await next.isEnabled()) await next.click();
  await last.click();
  await expect(page.getByRole("complementary", { name: "Student 13" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(last).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

for (const size of [4, 9]) {
  test(`${size}-person grid fills active slots and keeps webcam inside its student tile`, async ({ page }) => {
    await page.goto(`/tests/browser/fixtures/proctor-grid.html?size=${size}`);
    const tiles = page.getByRole("button", { name: /Student/ });
    await expect(tiles).toHaveCount(size);
    await expect(page.getByRole("button", { name: /Student 00/ })).toHaveCount(0);
    const tile = tiles.first();
    await expect(tile.locator("video")).toHaveCount(2);
    await expect.poll(() => tile.locator("video").evaluateAll(videos =>
      videos.every(video => (video as HTMLVideoElement).videoWidth > 0))).toBe(true);
    const screen = await tile.boundingBox();
    const webcam = await tile.locator("video").nth(1).boundingBox();
    expect(webcam!.x).toBeGreaterThan(screen!.x);
    expect(webcam!.x + webcam!.width).toBeLessThanOrEqual(screen!.x + screen!.width);
    expect(webcam!.y + webcam!.height).toBeLessThanOrEqual(screen!.y + screen!.height);
    await page.screenshot({ path: test.info().outputPath("grid.png") });
    await page.getByRole("button", { name: /下一頁|Next page/ }).click();
    await expect(tiles).toHaveCount(Math.min(size, 10 - size));
    await page.getByRole("button", { name: "Toggle sharing" }).click();
    await expect(tiles).toHaveCount(0);
    await page.getByRole("button", { name: "Toggle sharing" }).click();
    await expect(tiles).toHaveCount(Math.min(size, 10 - size));
  });
}

test("reopen confirmation is above the student drawer and applies only on confirmation", async ({ page }) => {
  const reopened: number[] = [];
  await page.route("**/api/v1/contests/fixtures/participants/4/dashboard/", route => route.fulfill({ json: {
    participant: { user_id: 4, username: "Student 04", exam_status: "submitted" },
    actions: { can_reopen_exam: true },
  } }));
  await page.route("**/api/v1/contests/fixtures/reopen_exam/", route => {
    reopened.push(route.request().postDataJSON().user_id);
    return route.fulfill({ json: {} });
  });
  await page.goto("/tests/browser/fixtures/proctor-grid.html?panel&student");
  const reopen = page.getByRole("button", { name: "恢復作答", exact: true });
  await reopen.click();
  const dialog = page.getByTestId("confirm-modal");
  const confirm = dialog.getByRole("button", { name: "恢復作答" });
  await expect(confirm).toBeVisible();
  // A covered button can still receive pointer events when the drawer is inert.
  expect(await confirm.evaluate(button => {
    const { x, y, width, height } = button.getBoundingClientRect();
    const drawer = document.querySelector<HTMLElement>('[role="dialog"]:not([data-testid="confirm-modal"])')!;
    drawer.style.pointerEvents = "auto";
    const top = document.elementFromPoint(x + width / 2, y + height / 2);
    drawer.style.removeProperty("pointer-events");
    return button.contains(top);
  })).toBe(true);
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(dialog).toBeHidden();
  expect(reopened).toEqual([]);
  await reopen.click();
  await confirm.click();
  await expect.poll(() => reopened).toEqual([4]);
});

test("only an explicit retake grants a new clock to the selected student", async ({ page }) => {
  const grants: unknown[] = [];
  const token = "af90402e-f7fe-4225-825a-90206784c7ee";
  await page.route("**/api/v1/contests/fixtures/participants/4/dashboard/", route => route.fulfill({ json: {
    participant: { user_id: 4, username: "Student 04", exam_status: grants.length ? "not_started" : "submitted" },
    actions: { can_reopen_exam: false, retake_attempt_id: grants.length ? null : token },
  } }));
  await page.route("**/api/v1/contests/fixtures/grant_retake/", route => {
    grants.push(route.request().postDataJSON());
    return route.fulfill({ json: { exam_status: "not_started" } });
  });
  await page.goto("/tests/browser/fixtures/proctor-grid.html?panel&student");
  const allow = page.getByRole("button", { name: "允許重新作答", exact: true });
  await allow.click();
  const dialog = page.getByTestId("confirm-modal");
  await expect(dialog).toContainText("180");
  await expect(dialog).toContainText("Student 04");
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(dialog).toBeHidden();
  expect(grants).toEqual([]);
  await allow.click();
  await dialog.getByRole("button", { name: "允許重新作答" }).click();
  await expect.poll(() => grants).toEqual([{ user_id: 4, attempt_id: token }]);
  await expect(allow).toHaveCount(0);
});

test("opens a submission and its contest question after leaving patrol", async ({ page, isMobile }) => {
  test.skip(isMobile, "Uses the desktop sidebar");
  await page.goto("/tests/browser/fixtures/student-rail.html?teacher");
  const score = page.locator("th[aria-sort]");
  await score.getByRole("button").click();
  await expect(score).toHaveAttribute("aria-sort", "descending");
  await page.locator("tbody td:first-child button").first().click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "下載報告" }).click();
  expect((await download).suggestedFilename()).toBe("report_demo_101.pdf");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "巡場確認" }).click();
  await page.getByRole("button", { name: "監考總覽" }).click();
  await page.getByRole("link", { name: "提交列表" }).click();
  // Outlined verdict icons must keep their interior clear and use distinct strokes.
  const passed = page.locator('tbody [data-status-tone="success"] svg').first();
  const failed = page.locator('tbody [data-status-tone="danger"] svg').first();
  for (const icon of [passed, failed]) {
    await expect(icon).toHaveCSS("fill", "none");
    await expect(icon).not.toHaveCSS("stroke", "none");
  }
  const successStroke = await passed.evaluate(icon => getComputedStyle(icon).stroke);
  await expect(failed).not.toHaveCSS("stroke", successStroke);
  await page.getByRole("button", { name: "查看詳情" }).first().click();
  const title = page.getByRole("button", { name: "A. 兩數之和" });
  await title.click();
  await expect(page.getByText("題目描述", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(title).toBeVisible();
});
