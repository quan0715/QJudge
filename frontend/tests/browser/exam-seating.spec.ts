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

test("teachers reflow desk groups, exchange seats and locate a flagged candidate", async ({ page }) => {
  const roster = Array.from({ length: 24 }, (_, i) => ({
    user_id: String(i + 1), display_name: "考生" + (i + 1), username: "id" + (100 + i),
    exam_status: i === 7 ? "locked" : "in_progress", violation_count: i === 7 ? 1 : 0,
  }));
  let grid = Array.from({ length: 4 }, (_, r) => roster.slice(r * 6, r * 6 + 6).map(p => p.user_id));
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    if (request.method() === "PUT") grid = request.postDataJSON().grid;
    const json = request.url().includes("seat-plan") ? { grid, version: 1 }
      : request.url().includes("participants") ? roster : [];
    await route.fulfill({ json });
  });
  await page.goto("/tests/browser/fixtures/exam-seating.html");
  const seat = (name: string) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(seat("儲存座位表")).toBeInViewport({ ratio: 1 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.setViewportSize({ width: 1280, height: 720 });
  await seat("四人分組").click();
  await expect(seat("4-1 · 考生13")).toBeVisible();
  await seat("1-1 · 考生1").dragTo(seat("1-2 · 考生2"));
  await expect(seat("1-1 · 考生2")).toBeVisible();
  await expect(seat("1-2 · 考生1")).toBeVisible();
  await seat("儲存座位表").click();
  await expect(seat("儲存座位表")).toBeDisabled();
  await page.getByRole("link", { name: "監考座位圖" }).click();
  await page.getByRole("button", { name: /^警示/ }).click();
  const locked = seat("2-2 · 考生8 · 已鎖定 · 警示");
  await expect(locked).toHaveCSS("opacity", "1");
  await expect(seat("1-1 · 考生2 · 作答中")).toHaveAttribute("data-muted", "true");
  await page.getByRole("button", { name: /^警示/ }).click();
  await page.getByRole("searchbox").fill("id107");
  await expect(locked).toHaveCSS("opacity", "1");
  await expect(seat("1-1 · 考生2 · 作答中")).toHaveAttribute("data-muted", "true");
});
