import { expect, test } from "@playwright/test";

test("rapid next clicks during the animated tour start the exam once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/tests/browser/fixtures/exam-tour.html");
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 10000 });
  await page.mouse.click(8, 8);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByTestId("starts")).toHaveText("0");
  await page.getByRole("button", { name: /開始導覽|Start tour/ }).click();
  for (let step = 1; step <= 4; step++) {
    await expect(page.locator(".driver-popover-progress-text")).toHaveText(`${step} / 4`, {timeout: 5000});
    await expect(page.getByTestId("starts")).toHaveText("0");
    await page.locator(".driver-popover-next-btn").dispatchEvent("click");
  }
  await expect(page.getByTestId("starts")).toHaveText("1");
  await expect(page.locator(".driver-popover")).toHaveCount(0);
});
