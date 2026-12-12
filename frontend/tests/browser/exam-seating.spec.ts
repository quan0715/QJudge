import { expect, test } from "@playwright/test";

test("a 50-seat room fits the editor, monitor and projection at 1280×720", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Validates the classroom display viewport");
  await page.setViewportSize({ width: 1280, height: 720 });
  const names = Array.from({ length: 50 }, (_, i) => `考生${String(i + 1).padStart(2, "0")}`);
  names[49] = "Alexandra Montgomery";
  const grid = Array.from({ length: 5 }, (_, r) => Array.from({ length: 11 }, (_, c) =>
    c === 5 ? null : String(r * 10 + c + 1 - Number(c > 5)),
  ));
  await page.route("**/api/v1/**", async route => {
    const url = route.request().url();
    const json = url.includes("seat-plan") ? { grid, version: 1 }
      : url.includes("seat-projection") ? { grid: grid.map(row => row.map(id => id ? names[Number(id) - 1] : id)), version: 1 }
      : url.includes("participants") ? names.map((display_name, i) => ({ user_id: String(i + 1), display_name, exam_status: "in_progress" }))
      : url.includes("attendance") ? { purpose: "check_in", qr_value: "test", manual_code: "789123", expires_at: "2099-12-31T08:00:00Z" } : [];
    await route.fulfill({ json });
  });

  await page.goto("/tests/browser/fixtures/exam-seating.html");
  const chart = page.getByLabel("教室配置圖", { exact: true });
  async function expectAllSeatsOnScreen(minimumLineHeight: number) {
    await expect(chart.locator("strong")).toHaveCount(50);
    await expect(chart.locator("strong").last()).toHaveText(names[49]);
    await expect.poll(() => chart.evaluate((room, min) => {
      const within = room.getBoundingClientRect();
      return [...room.querySelectorAll("strong")].every(name => {
        const rect = name.getBoundingClientRect();
        return rect.height >= min && rect.left >= Math.max(0, within.left)
          && rect.right <= Math.min(innerWidth, within.right)
          && rect.top >= Math.max(0, within.top) && rect.bottom <= Math.min(innerHeight, within.bottom);
      });
    }, minimumLineHeight)).toBe(true);
  }

  await expectAllSeatsOnScreen(17);
  await page.getByRole("link", { name: "監考座位圖" }).click();
  await expectAllSeatsOnScreen(17);
  await page.getByRole("link", { name: "考場投影" }).click();
  await expect(page.getByText("789123")).toBeVisible();
  await page.getByRole("button", { name: "座位圖", exact: true }).click();
  await expect(page.getByText("789123")).toHaveCount(0);
  await expectAllSeatsOnScreen(22);
  const longName = chart.getByText(names[49], { exact: true });
  await expect.poll(() => longName.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.getByRole("button", { name: "簽到／簽退", exact: true }).click();
  await expect(page.getByText("789123")).toBeVisible();
});
