import { expect, test } from "@playwright/test";

test("switches grid size and returns from a focused student to the same page", async ({ page }) => {
  await page.route("**/api/v1/contests/fixtures/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/targets/")) return route.fulfill({ json: { targets:
      Array.from({ length: 10 }, (_, i) => ({ user_id: String(i + 4), identity: String(i + 4), sources: ["screen_share"] })),
    } });
    if (path.endsWith("/config/")) return route.fulfill({ json: { enabled: false, configured: false } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/tests/browser/fixtures/proctor-grid.html?panel");
  const four = page.getByRole("button", { name: "4 格" });
  const nine = page.getByRole("button", { name: "9 格" });
  await expect(four).toHaveAttribute("aria-pressed", "true");
  await nine.click();
  await expect(page.getByRole("button", { name: /Student/ })).toHaveCount(9);
  await page.getByRole("button", { name: "下一頁" }).click();
  const last = page.getByRole("button", { name: /Student 13/ });
  await last.click();
  await expect(page.getByRole("complementary", { name: "Student 13" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nine).toHaveAttribute("aria-pressed", "true");
  await expect(last).toBeVisible();
  await expect(page.getByRole("button", { name: /Student/ })).toHaveCount(1);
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
