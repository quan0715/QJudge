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

  await expect(chart.locator("strong")).toHaveCount(0);
  await page.getByRole("tab", { name: "安排考生" }).click();
  await expectAllSeatsOnScreen(17);
  await page.getByRole("link", { name: "監考座位圖" }).click();
  await expectAllSeatsOnScreen(17);
  await page.getByRole("link", { name: "考場投影" }).click();
  await expect(page.getByText("789123")).toBeVisible();
  await page.getByRole("button", { name: "座位圖", exact: true }).click();
  await expect(page.getByText("789123")).toHaveCount(0);
  await expectAllSeatsOnScreen(22);
  const longName = chart.getByText(names[49], { exact: true });
  await expect.poll(() => longName.evaluate(el =>
    el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1
  )).toBe(true);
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
  await page.getByRole("tab", { name: "安排考生" }).click();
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
  const lockColor = await locked.getByRole("img", { name: "已鎖定" }).locator("svg").evaluate(icon => getComputedStyle(icon).fill);
  await expect(locked.locator("svg rect")).toHaveCSS("stroke", lockColor);
  await expect(seat("1-1 · 考生2 · 作答中")).toHaveAttribute("data-muted", "true");
  await page.getByRole("button", { name: /^警示/ }).click();
  await page.getByRole("searchbox").fill("id107");
  await expect(locked).toHaveCSS("opacity", "1");
  await expect(seat("1-1 · 考生2 · 作答中")).toHaveAttribute("data-muted", "true");
});

test("drawing previews a rectangle, supports cancellation and saves one undoable edit", async ({ page }) => {
  const grid: (string | null | false)[][] = [["1", "2", null, "3"], ["4", "", null, "5"], ["6", "7", null, "8"]];
  const roster = Array.from({ length: 8 }, (_, i) => ({
    user_id: String(i + 1), display_name: "考生" + (i + 1), exam_status: "in_progress",
  }));
  let saved: typeof grid | undefined;
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    if (request.method() === "PUT") saved = request.postDataJSON().grid;
    const json = request.url().includes("seat-plan") ? { grid: saved ?? grid, version: 1 }
      : request.url().includes("participants") ? roster : [];
    await route.fulfill({ json });
  });
  await page.goto("/tests/browser/fixtures/exam-seating.html");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const point = async (name: string) => {
    const box = await button(name).boundingBox();
    if (!box) throw new Error(name);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  };
  const draw = async (from: string, to: string) => {
    await point(from);
    await page.mouse.down();
    await point(to);
  };
  await button("走道").click();
  await draw("3-2 · 座位", "2-1 · 座位");
  await expect(page.getByText("2 × 2 · 3 人將回到待排座名單")).toBeVisible();
  await expect(button("儲存座位表")).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(button("儲存座位表")).toBeDisabled();
  await draw("3-2 · 座位", "2-1 · 座位");
  await page.mouse.up();
  await expect(page.getByText("尚有 3 人未排座")).toBeVisible();
  await expect(button("2-2 · 走道")).toBeVisible();
  await button("復原上一步").click();
  await expect(button("3-2 · 座位")).toBeVisible();
  await expect(button("儲存座位表")).toBeDisabled();
  await button("切換前後視角").click();
  await button("座位").click();
  await draw("1-2 · 座位", "3-3 · 走道");
  await page.mouse.up();
  await expect(button("1-2 · 座位")).toBeVisible();
  await expect(button("3-3 · 座位")).toBeVisible();
  await button("走道").click();
  await draw("1-4 · 座位", "3-4 · 座位");
  await page.mouse.up();
  await button("停用").click();
  await draw("2-1 · 座位", "2-2 · 座位");
  await page.mouse.up();
  await expect(button("2-1 · 停用")).toBeVisible();
  await expect(page.getByText("考生4")).toHaveCount(0);
  await page.getByRole("tab", { name: "安排考生" }).click();
  await expect(button("2-1 · 停用")).toBeDisabled();
  await expect(button("考生4")).toBeVisible();
  await expect(button("1-2 · 考生2")).toBeVisible();
  await button("儲存座位表").click();
  await expect(button("儲存座位表")).toBeDisabled();
  await page.reload();
  await expect(button("2-1 · 停用")).toBeVisible();
  await expect(button("1-4 · 走道")).toBeVisible();
  expect(saved).toEqual([["1", "2", "", null], [false, false, "", null], ["6", "7", "", null]]);
});

test("every view preserves classroom geometry and only active proctor seats animate", async ({ page }) => {
  const grid = [
    ["1", null, false, "2"],
    [null, null, null, null],
    ["", null, "3", "4"],
  ];
  const roster = ["林子晴", "周承翰", "張品妍", "Alexandra Montgomery"].map((display_name, i) => ({
    user_id: String(i + 1), display_name, exam_status: i === 2 ? "submitted" : "in_progress", violation_count: i === 1 ? 1 : 0,
  }));
  await page.route("**/api/v1/**", async route => {
    const url = route.request().url();
    const projection = grid.map(row => row.map(id => id ? roster[Number(id) - 1].display_name : id));
    await route.fulfill({ json: url.includes("seat-plan") ? { grid, version: 1 }
      : url.includes("seat-projection") ? { grid: projection, version: 1 }
      : url.includes("participants") ? roster : [] });
  });
  const chart = page.getByLabel("教室配置圖", { exact: true });
  const geometry = () => chart.evaluate(room => {
    const rect = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x, y, width, height];
    };
    return [...room.querySelectorAll('[id^="room-cell-"], [data-axis]')].map(element => {
      const desk = element.querySelector("svg rect");
      return [element.id || element.textContent, rect(element), desk && rect(desk)];
    });
  });
  // Compare in cell units: the projector has more space because it has no side panel.
  const proportions = () => chart.evaluate(room => {
    const cells = [...room.querySelectorAll("[data-type]")];
    const origin = cells[0].getBoundingClientRect();
    const relative = (el: Element) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return [x - origin.x, y - origin.y, width, height].map(v => Math.round(v / origin.width * 100));
    };
    return cells.map(cell => {
      const screen = cell.querySelector("svg rect");
      return [cell.getAttribute("data-type"), relative(cell), screen && relative(screen)];
    });
  });
  for (const width of [1280, 390]) {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
    await page.goto("/tests/browser/fixtures/exam-seating.html");
    await expect(chart.locator('[id^="room-cell-"]')).toHaveCount(12);
    await page.evaluate(() => document.fonts.ready);
    if (width === 390) {
      await page.getByRole("button", { name: "切換前後視角" }).click();
      await page.getByRole("button", { name: "放大檢視" }).click();
      await chart.evaluate(room => room.scrollTo(90, 80));
      const zoomed = await geometry();
      await page.getByRole("tab", { name: "安排考生" }).click();
      expect(await geometry()).toEqual(zoomed);
      await page.getByRole("tab", { name: "配置教室" }).click();
      await page.getByRole("button", { name: "顯示全場" }).click();
      await page.getByRole("button", { name: "切換前後視角" }).click();
    }
    await expect(chart.getByText("前門")).toHaveAttribute("data-side", "right");
    await expect(chart.getByText("後門")).toHaveAttribute("data-side", "right");
    const layout = await geometry();
    const floor = await proportions();
    expect(floor[1][1]).toEqual([100, 0, 50, 100]);
    expect(floor[4][1]).toEqual([0, 100, 100, 50]);
    await page.getByRole("tab", { name: "安排考生" }).click();
    await expect(chart.locator("strong")).toHaveCount(4);
    expect(await geometry()).toEqual(layout);
    await page.getByRole("link", { name: "監考座位圖" }).click();
    await expect(chart.getByRole("img", { name: "已交卷" })).toBeVisible();
    await expect(chart.getByText("已交卷")).toHaveCount(0);
    await expect(chart.getByText("作答中")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^作答中/ })).toBeVisible();
    await expect(chart.getByRole("img", { name: "警示" })).toHaveCount(1);
    // The monitor gets the full workspace width below the progress bar.
    expect(await proportions()).toEqual(floor);
    const bar = page.getByRole("group", { name: "全班進度" });
    const bounds = await bar.boundingBox();
    const room = await chart.boundingBox();
    expect(bounds && room && bounds.y + bounds.height <= room.y + 1).toBe(true);
    expect(room?.width).toBe(width);
    await bar.getByRole("button", { name: /^作答中/ }).click();
    await expect(chart.locator("#room-cell-3-3")).toHaveAttribute("data-muted", "true");
    await bar.getByRole("button", { name: /^全班進度/ }).click();
    await expect(chart.locator("#room-cell-3-3")).not.toHaveAttribute("data-muted", "true");
    const active = chart.locator("#room-cell-1-1");
    const submitted = chart.locator("#room-cell-3-3");
    const flagged = chart.locator("#room-cell-1-4");
    const stroke = (node: Element) => getComputedStyle(node.querySelector("svg rect")!).stroke;
    const iconColor = (node: Element) => getComputedStyle(node.querySelector("svg")!).fill;
    expect(await active.evaluate(stroke)).toBe(await submitted.evaluate(stroke));
    expect(await active.getByRole("img").evaluate(iconColor)).not.toBe(await submitted.getByRole("img").evaluate(iconColor));
    expect(await flagged.evaluate(stroke)).toBe(await flagged.getByRole("img", { name: "警示" }).evaluate(iconColor));
    const animations = (node: Element) => node.getAnimations({ subtree: true }).length;
    await expect.poll(() => active.evaluate(animations)).toBe(1);
    expect(await active.locator(":scope > svg").evaluate(animations)).toBe(0);
    expect(await submitted.evaluate(animations)).toBe(0);
    await expect(page.getByRole("combobox", { name: "作答中動畫" })).toHaveCount(0);
    const opacity = await active.evaluate(node => {
      const effect = node.getAnimations({ subtree: true })[0].effect as KeyframeEffect;
      return effect.getKeyframes().map(frame => Number(frame.opacity));
    });
    expect(opacity[1]).toBeGreaterThan(opacity[0]);
    expect(opacity.at(-1)).toBe(opacity[0]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(() => active.evaluate(animations)).toBe(0);
    await expect(active.getByRole("img", { name: "作答中" })).toBeVisible();
    await page.goto("/tests/browser/fixtures/exam-seating.html?demo=projection&view=seating");
    await expect(chart.locator("strong")).toHaveCount(4);
    expect(await proportions()).toEqual(floor);
    await expect(chart.getByText("前門")).toHaveAttribute("data-side", "right");
    await expect(chart.getByText("後門")).toHaveAttribute("data-side", "right");
    await expect(chart.locator("[data-status-tone]")).toHaveCount(0);
    await expect(chart.getByText("林子晴")).toBeVisible();
  }
});

test("a 60-seat classroom keeps both doors and targets the right desk next to a narrow aisle", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const grid = Array.from({ length: 6 }, () => ["", "", "", null, "", "", "", "", null, "", "", ""]);
  let plan = { version: 1, grid };
  await page.route("**/api/v1/**", async route => {
    if (route.request().method() === "PUT") plan = { ...route.request().postDataJSON(), version: 2 };
    await route.fulfill({ json: route.request().url().includes("seat-plan") ? plan : [] });
  });
  await page.goto("/tests/browser/fixtures/exam-seating.html");
  const chart = page.getByLabel("教室配置圖", { exact: true });
  const front = page.getByRole("combobox", { name: "前門" });
  const rear = page.getByRole("combobox", { name: "後門" });
  await expect(front).toHaveValue("right");
  await expect(rear).toHaveValue("right");
  await rear.selectOption("none");
  await expect(chart.getByText("後門")).toHaveCount(0);
  await page.getByRole("button", { name: "復原上一步" }).click();
  await expect(chart.getByText("後門")).toHaveAttribute("data-side", "right");
  await expect(chart.locator('[data-type="desks"]')).toHaveCount(60);
  await page.getByRole("button", { name: "停用", exact: true }).click();
  const desk = chart.locator("#room-cell-1-5");
  await desk.click({ position: { x: 3, y: 20 } });
  await expect(desk).toHaveAttribute("data-type", "blocked");
  await expect(chart.locator("#room-cell-1-4")).toHaveAttribute("data-type", "aisle");
  await page.getByRole("button", { name: "切換前後視角" }).click();
  await expect(front).toHaveValue("left");
  await expect(rear).toHaveValue("left");
  await expect(chart.getByText("前門")).toHaveAttribute("data-side", "left");
  await expect(chart.getByText("後門")).toHaveAttribute("data-side", "left");
  await front.selectOption("right");
  await rear.selectOption("right");
  await page.getByRole("button", { name: "儲存座位表" }).click();
  await expect(page.getByRole("button", { name: "儲存座位表" })).toBeDisabled();
  await page.reload();
  await expect(front).toHaveValue("left");
  await expect(rear).toHaveValue("left");
  await expect(desk).toHaveAttribute("data-type", "blocked");
});
