import { expect, test } from "@playwright/test";

const path = "/tests/browser/fixtures/exam-tour.html";

test("only offers the tour after starting and allows immediate answering", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(path);
  await expect(page.getByText("開始導覽")).toHaveCount(0);
  await page.getByRole("button", { name: "開始作答" }).click();
  await expect(page.getByRole("heading", { name: "準備進入考試" })).toBeVisible();
  await expect(page.getByTestId("starts")).toHaveText("0");
  await expect(page.getByTestId("starts")).toHaveText("1");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("開始導覽")).toBeVisible();
  await page.getByRole("textbox").fill("draft");
  await page.getByText("直接作答").click();
  await expect(page.getByRole("textbox")).toHaveValue("draft");
  await expect(page.getByText("開始導覽")).toHaveCount(0);
  await page.goto(path + "?resume");
  await page.reload();
  await expect(page.getByRole("textbox")).toBeVisible();
  await expect(page.getByText("開始導覽")).toHaveCount(0);
  await page.getByText("重看操作導覽").click();
  await expect(page.locator(".driver-popover")).toBeVisible();
});

for (const coding of [true, false]) {
  test("the " + (coding ? "coding" : "paper") + " tour stays in the active attempt", async ({ page }) => {
    await page.setViewportSize({ width: coding ? 1440 : 390, height: 844 });
    await page.goto(path + (coding ? "?coding" : ""));
    await page.getByRole("button", { name: "開始作答" }).click();
    await page.getByText("開始導覽").click({ timeout: 15000 });
    await expect(page.getByText("直接作答")).toHaveCount(0);
    for (let step = 1; step <= 4; step++) {
      await expect(page.locator(".driver-popover-progress-text")).toHaveText(`${step} / 4`);
      await page.locator(".driver-popover-next-btn").click();
    }
    await expect(page.locator(".driver-popover")).toHaveCount(0);
    await page.getByText("重看操作導覽").click();
    await page.locator(".driver-popover-close-btn").click();
    await expect(page.locator(".driver-popover")).toHaveCount(0);
    await expect(page.getByTestId("starts")).toHaveText("1");
    await expect(page.getByRole("textbox")).toBeEditable();
  });
}
