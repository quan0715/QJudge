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
  async function expectSeatsOnScreen(minimumLineHeight: number, expected = names) {
    await expect(chart.locator("strong")).toHaveText(expected);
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

  async function expectAlignedEditor() {
    const panel = page.getByRole("complementary").filter({ has: page.getByRole("tablist") });
    const zoom = page.getByRole("button", { name: "放大檢視" });
    const dividerX = await zoom.evaluate(button => button.previousElementSibling!.getBoundingClientRect().x);
    expect(dividerX).toBe(await panel.evaluate(el => el.getBoundingClientRect().x));
  }
  await expect(chart.locator("strong")).toHaveCount(0);
  await expectAlignedEditor();
  await page.getByRole("tab", { name: "安排考生" }).click();
  await expectAlignedEditor();
  await expectSeatsOnScreen(17);
  await page.getByRole("link", { name: "監考座位圖" }).click();
  await expectSeatsOnScreen(17);
  await page.getByRole("link", { name: "考場投影" }).click();
  const toggle = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(toggle("座位圖")).toHaveAttribute("aria-pressed", "false");
  await toggle("座位圖").click();
  await expect(toggle("座位圖")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("789123")).toHaveCount(0);
  await expectSeatsOnScreen(22);
  // Shorter displays still page and retain the paused slide.
  await page.setViewportSize({ width: 1280, height: 550 });
  await page.getByRole("button", { name: "暫停輪播" }).click();
  await expectSeatsOnScreen(22, names.slice(0, 30));
  await expect(chart.locator('[data-axis="column"]')).toHaveText(["1", "2", "3", "4", "5", "7", "8", "9", "10", "11"]);
  await expect(chart.locator("#room-cell-1-1 [data-seat-tile] > span")).toHaveCSS("clip-path", "inset(50%)");
  expect(await chart.locator("[data-axis]").evaluateAll(labels =>
    labels.every(label => parseFloat(getComputedStyle(label).fontSize) >= 22)
  )).toBe(true);
  await page.getByRole("button", { name: "下一段" }).click();
  await expectSeatsOnScreen(22, names.slice(30));
  const longName = chart.getByText(names[49], { exact: true });
  await expect.poll(() => longName.evaluate(el =>
    el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1
  )).toBe(true);
  await toggle("座位圖").click();
  await expect(chart).toHaveCount(0);
  await expect(page.getByText("距離開始")).toBeVisible();
  await toggle("QR Code").click();
  await expect(page.getByText("789123")).toBeVisible();
  await expect(chart).toHaveCount(0);
  await toggle("座位圖").click();
  await expect(page.getByText("789123")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "繼續輪播" })).toBeVisible();
  await expectSeatsOnScreen(22, names.slice(30));
});

test("teachers insert an aisle, exchange seats and locate a flagged candidate", async ({ page }) => {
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
  await seat("走道").click();
  await seat("3-1 · 座位").click({ position: { x: 30, y: 3 } });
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
  await expect(locked.locator("[data-seat-tile]")).toHaveCSS("border-top-color", lockColor);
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
  await button("橡皮擦").click();
  await point("3-2 · 座位");
  await expect(button("3-2 · 座位").locator("[data-seat-tile]")).toHaveCount(0);
  await expect(button("儲存座位表")).toBeDisabled();
  await point("2-1 · 座位");
  await expect(button("3-2 · 座位").locator("[data-seat-tile]")).toHaveCount(1);
  await draw("3-2 · 座位", "2-1 · 座位");
  await expect(page.getByText("2 × 2 · 3 人將回到待排座名單")).toBeVisible();
  await expect(button("儲存座位表")).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(button("儲存座位表")).toBeDisabled();
  await draw("3-2 · 座位", "2-1 · 座位");
  await page.mouse.up();
  await expect(page.getByText("尚有 3 人未排座")).toBeVisible();
  await expect(button("2-2 · 空地")).toBeVisible();
  await button("復原上一步").click();
  await expect(button("3-2 · 座位")).toBeVisible();
  await expect(button("儲存座位表")).toBeDisabled();
  await button("旋轉座位圖 180°").click();
  await button("座位").click();
  await draw("1-2 · 座位", "3-3 · 走道");
  await page.mouse.up();
  await expect(button("1-2 · 座位")).toBeVisible();
  await expect(button("3-3 · 走道")).toBeVisible();
  await button("橡皮擦").click();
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
  await expect(button("1-4 · 空地")).toBeVisible();
  expect(saved).toEqual([["1", "2", null, 0], [false, false, null, 0], ["6", "7", null, 0]]);
});

test("every view preserves classroom geometry and only active proctor seats animate", async ({ page }) => {
  const grid = [
    ["1", null, false, "2"],
    [null, null, null, null],
    [0, null, "3", "4"],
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
      const desk = element.querySelector("[data-seat-tile]");
      return [element.id || element.textContent, rect(element), desk && rect(desk)];
    });
  });
  // Compare in cell units: the projector has more space because it has no side panel.
  const proportions = (columnOffset = 0) => chart.evaluate((room, offset) => {
    const cells = [...room.querySelectorAll("[data-type]")];
    const origin = cells[0].getBoundingClientRect();
    const relative = (el: Element) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      const units = [x - origin.x, y - origin.y, width, height].map((v, i) =>
        Math.round(v / (i % 2 ? origin.height : origin.width) * 100));
      units[0] += offset;
      return units;
    };
    return cells.map(cell => {
      const desk = cell.querySelector("[data-seat-tile]");
      return [cell.getAttribute("data-type"), relative(cell), desk && relative(desk)];
    });
  }, columnOffset);
  for (const width of [1280, 390]) {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
    await page.goto("/tests/browser/fixtures/exam-seating.html");
    await expect(chart.locator('[id^="room-cell-"]')).toHaveCount(12);
    await page.evaluate(() => document.fonts.ready);
    if (width === 390) {
      await page.getByRole("button", { name: "旋轉座位圖 180°" }).click();
      await page.getByRole("button", { name: "放大檢視" }).click();
      await chart.evaluate(room => room.scrollTo(90, 80));
      const zoomed = await geometry();
      await page.getByRole("tab", { name: "安排考生" }).click();
      expect(await geometry()).toEqual(zoomed);
      await page.getByRole("tab", { name: "配置教室" }).click();
      await page.getByRole("button", { name: "顯示全場" }).click();
      await page.getByRole("button", { name: "旋轉座位圖 180°" }).click();
    }
    await expect(chart.getByText("前門")).toHaveAttribute("data-side", "right");
    await expect(chart.getByText("後門")).toHaveAttribute("data-side", "right");
    const layout = await geometry();
    const floor = await proportions();
    expect(floor[1][1]).toEqual([100, 0, 50, 100]);
    expect(floor[8]).toEqual(["floor", [0, 150, 100, 100], null]);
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
    const border = (node: Element) => getComputedStyle(node.querySelector("[data-seat-tile]")!).borderTopColor;
    const iconColor = (node: Element) => getComputedStyle(node.querySelector("svg")!).stroke;
    expect(await active.evaluate(border)).toBe(await submitted.evaluate(border));
    expect(await active.getByRole("img").evaluate(iconColor)).not.toBe(await submitted.getByRole("img").evaluate(iconColor));
    expect(await flagged.evaluate(border)).toBe(await flagged.getByRole("img", { name: "警示" }).evaluate(iconColor));
    const animations = (node: Element) => node.getAnimations({ subtree: true }).length;
    await expect.poll(() => active.evaluate(animations)).toBe(1);
    await expect(active.locator(":scope > svg")).toHaveCount(0);
    await expect(active.getByText("1-1", { exact: true })).toBeVisible();
    expect(await active.locator("strong").evaluate(animations)).toBe(0);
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
    await page.getByRole("button", { name: "座位圖", exact: true }).click();
    await expect(chart.getByText("林子晴")).toBeVisible();
    if (width === 390) {
      // The projector splits after two desks and one half-width aisle.
      await page.getByRole("button", { name: "暫停輪播" }).click();
      await expect(chart.locator("strong")).toHaveText(["林子晴", "張品妍"]);
      expect(await proportions()).toEqual(floor.filter((_, i) => i % 4 !== 3));
      await page.getByRole("button", { name: "下一段" }).click();
      await expect(chart.locator("strong")).toHaveText(["周承翰", "Alexandra Montgomery"]);
      expect(await proportions(250)).toEqual(floor.filter((_, i) => i % 4 === 3));
      await expect(chart.getByText("前門")).toHaveAttribute("data-side", "right");
      await expect(chart.getByText("後門")).toHaveAttribute("data-side", "right");
      await page.getByRole("button", { name: "上一段" }).click();
    } else {
      await expect(chart.locator("strong")).toHaveCount(4);
      expect(await proportions()).toEqual(floor);
    }
    for (const door of ["前門", "後門"]) {
      if (width === 390) await expect(chart.getByText(door)).toHaveCount(0);
      else await expect(chart.getByText(door)).toHaveAttribute("data-side", "right");
    }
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
  const door = (end: string, side: string) => page.getByRole("group", { name: end, exact: true })
    .getByRole("button", { name: side, exact: true });
  await expect(door("前門", "右側")).toHaveAttribute("aria-pressed", "true");
  await expect(door("後門", "右側")).toHaveAttribute("aria-pressed", "true");
  await door("後門", "不標示").click();
  await expect(chart.getByText("後門")).toHaveCount(0);
  await page.getByRole("button", { name: "復原上一步" }).click();
  await expect(chart.getByText("後門")).toHaveAttribute("data-side", "right");
  await expect(chart.locator('[data-type="desks"]')).toHaveCount(60);
  await page.getByRole("button", { name: "停用", exact: true }).click();
  const desk = chart.locator("#room-cell-1-5");
  await desk.click({ position: { x: 3, y: 20 } });
  await expect(desk).toHaveAttribute("data-type", "blocked");
  await expect(chart.locator("#room-cell-1-4")).toHaveAttribute("data-type", "aisle");
  await page.getByRole("button", { name: "旋轉座位圖 180°" }).click();
  await expect(door("前門", "左側")).toHaveAttribute("aria-pressed", "true");
  await expect(door("後門", "左側")).toHaveAttribute("aria-pressed", "true");
  await expect(chart.getByText("前門")).toHaveAttribute("data-side", "left");
  await expect(chart.getByText("後門")).toHaveAttribute("data-side", "left");
  await door("前門", "右側").click();
  await door("後門", "右側").click();
  await page.getByRole("button", { name: "儲存座位表" }).click();
  await expect(page.getByRole("button", { name: "儲存座位表" })).toBeDisabled();
  await page.reload();
  await expect(door("前門", "左側")).toHaveAttribute("aria-pressed", "true");
  await expect(door("後門", "左側")).toHaveAttribute("aria-pressed", "true");
  await expect(desk).toHaveAttribute("data-type", "blocked");
});

test("editor hints distinguish drawing, inserting aisles and adding seats", async ({ page }, info) => {
  await page.route("**/api/v1/**", route => route.fulfill({ json: route.request().url().includes("seat-plan")
    ? { grid: [["", null, ""], ["", null, ""]], version: 1 } : [] }));
  await page.goto("/tests/browser/fixtures/exam-seating.html");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const tooltip = page.getByRole("tooltip");
  const row = button("新增一排座位");
  const column = button("新增一欄座位");
  const touch = info.project.name === "tablet";
  if (!touch) {
    await page.setViewportSize({ width: 390, height: 844 });
    await button("走道").click();
    await page.locator("#room-cell-1-1").hover();
    await expect(tooltip).toHaveText("沿格線插入半格走道");
    await page.locator('[data-axis="row"]').first().hover();
    await button("1 · 在後方插入橫向走道").hover();
    await expect(tooltip).toBeInViewport({ ratio: 1 });
    await expect(tooltip).toContainText("插入橫向走道");
    await column.hover();
    await expect(tooltip).toHaveText("新增一欄座位");
    await page.keyboard.press("Escape");
    await expect(tooltip).toHaveCount(0);
    await row.focus();
    await expect(tooltip).toHaveText("新增一排座位");
  }
  if (touch) { await row.tap(); await column.tap(); }
  else { await row.click(); await column.click(); }
  await expect(page.locator("#room-cell-3-4")).toHaveAttribute("data-type", "desks");
  await expect(page.locator("#room-cell-3-2")).toHaveAttribute("data-type", "aisle");
  // Expanding the room can move a new desk beneath the pointer.
  if (!touch) await page.mouse.move(1, 1);
  await expect(tooltip).toHaveCount(0);
  await page.getByRole("tab", { name: "安排考生" }).click();
  await expect(column).toHaveCount(0);
  if (!touch) {
    await page.locator("#room-cell-1-1").hover();
    await expect(tooltip).toContainText("點選空位安排考生");
  }
});

test("preview, insert a half aisle, then add or delete a track using its number", async ({ page }, info) => {
  const grid = [["1", "2"], ["", false]];
  const roster = ["1", "2"].map(user_id => ({ user_id, display_name: "考生" + user_id }));
  await page.route("**/api/v1/**", route => route.fulfill({ json: route.request().url().includes("seat-plan")
    ? { grid, version: 1 } : route.request().url().includes("participants") ? roster : [] }));
  await page.goto("/tests/browser/fixtures/exam-seating.html?theme=dark");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const cell = (id: string) => page.locator("#room-cell-" + id);
  const touch = info.project.name === "tablet";
  const reveal = async (axis: string, index: number) => {
    const number = page.locator(`[data-axis="${axis}"]`).nth(index - 1);
    if (touch) await number.tap();
    else await number.hover();
  };
  await button("走道").click();
  const box = (await cell("1-2").boundingBox())!;
  const position = { x: 3, y: box.height / 2 };
  if (touch) await cell("1-2").tap({ position });
  else {
    await cell("1-2").hover({ position });
    await expect(button("儲存座位表")).toBeDisabled();
    await page.mouse.down();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(cell("1-3")).toHaveCount(0);
    await cell("1-2").click({ position });
  }
  await expect(cell("1-2")).toHaveAttribute("data-type", "aisle");
  expect((await cell("1-2").boundingBox())!.width).toBeCloseTo(box.width / 2);
  await expect(cell("2-3")).toHaveAttribute("data-type", "blocked");
  await button("座位").click();
  await reveal("row", 1);
  await expect(cell("3-1")).toHaveCount(0);
  const add = button("1 · 在下方新增一排座位");
  if (touch) await add.tap();
  else await add.click();
  await expect(cell("2-2")).toHaveAttribute("data-type", "aisle");
  await expect(cell("3-3")).toHaveAttribute("data-type", "blocked");
  await reveal("column", 3);
  const remove = button("3 · 刪除這一欄");
  if (!touch) {
    await remove.hover();
    await expect(page.getByText(/1 人將回到待排座名單/)).toBeVisible();
    await expect(cell("1-3")).toBeVisible();
  }
  await expect(cell("1-3")).toBeVisible();
  if (touch) await remove.tap();
  else await remove.click();
  await expect(cell("1-3")).toHaveCount(0);
  await expect(page.getByText("尚有 1 人未排座")).toBeVisible();
  await button("復原上一步").click();
  await page.getByRole("tab", { name: "安排考生" }).click();
  await expect(button("1-3 · 考生2")).toBeVisible();
  await page.getByRole("tab", { name: "配置教室" }).click();
  await button("旋轉座位圖 180°").click();
  await button("走道").click();
  await cell("1-1").click({ position: { x: box.width / 2, y: 3 } });
  await expect(cell("2-1")).toHaveAttribute("data-type", "aisle");
  await expect(button("走道")).toContainText("2");
  await expect(cell("4-3")).toHaveAttribute("data-type", "blocked");
});

test("room dimensions only resize on commit and preserve assignments while typing", async ({ page }) => {
  await page.route("**/api/v1/**", route => route.fulfill({ json: route.request().url().includes("seat-plan")
    ? { grid: [["", null, "1"], ["", null, ""]], version: 1 }
    : [{ user_id: "1", display_name: "考生1" }] }));
  await page.goto("/tests/browser/fixtures/exam-seating.html?theme=dark");
  const columns = page.getByRole("spinbutton", { name: "欄數" });
  const rows = page.getByRole("spinbutton", { name: "排數" });
  await columns.fill("1");
  await expect(page.locator("#room-cell-1-3")).toBeVisible();
  await columns.fill("10");
  await columns.press("Enter");
  await expect(page.locator("#room-cell-2-10")).toBeVisible();
  await rows.fill("3");
  await rows.press("Tab");
  await expect(page.locator("#room-cell-3-2")).toHaveAttribute("data-type", "aisle");
  await rows.fill("1");
  await rows.press("Escape");
  await expect(rows).toHaveValue("3");
  await columns.fill("41");
  await columns.blur();
  await expect(columns).toHaveValue("10");
  await page.getByRole("tab", { name: "安排考生" }).click();
  await expect(page.getByRole("button", { name: "1-3 · 考生1" })).toBeVisible();
});

test("a six-row projection fits all sixty names without scrolling", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Projector resolutions");
  await page.goto("/tests/browser/fixtures/exam-seating.html?demo=projection&sample=1");
  await page.getByRole("button", { name: "座位圖", exact: true }).click();
  const chart = page.getByLabel("教室配置圖", { exact: true });
  for (const [width, height] of [[1024, 768], [1280, 720], [1280, 800], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await expect(chart.locator("strong")).toHaveCount(60);
    await expect(chart.locator('[data-axis="row"]')).toHaveText(["1", "2", "3", "4", "5", "6"]);
    await expect(chart.locator('[data-axis="column"]')).toHaveCount(10);
    await expect.poll(() => chart.evaluate(room =>
      [room, ...room.querySelectorAll("strong")].every(node =>
        node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1)
    )).toBe(true);
  }
});

test("the room overview jumps between two full-width sections of 60 seats", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Projector resolutions");
  const grid = Array.from({ length: 12 }, (_, r) =>
    Array.from({ length: 12 }, (_, c) => c === 3 || c === 8 ? null : String(r * 12 + c)));
  await page.route("**/api/v1/**", route => route.fulfill({
    json: route.request().url().includes("seat-projection") ? { grid, version: 1 } : [],
  }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/tests/browser/fixtures/exam-seating.html?demo=projection");
  await page.getByRole("button", { name: "座位圖", exact: true }).click();
  await page.getByRole("button", { name: "暫停輪播" }).click();
  const chart = page.getByLabel("教室配置圖", { exact: true });
  for (const [width, height] of [[1024, 768], [1280, 720], [1280, 800], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    for (const zone of ["後段", "前段"]) {
      const target = page.getByRole("button", { name: new RegExp("^" + zone) });
      await target.click();
      await expect(target).toHaveAttribute("aria-current", "location");
      await expect(chart.locator("strong")).toHaveText(grid.slice(zone === "前段" ? 0 : 6, zone === "前段" ? 6 : 12)
        .flat().filter((name): name is string => name !== null));
      await expect(chart.locator('[data-axis="column"]')).toHaveCount(10);
      expect(await chart.evaluate(room => room.scrollHeight <= room.clientHeight + 1 && room.scrollWidth <= room.clientWidth + 1)).toBe(true);
    }
  }
});

test("projection moves between neighboring zones and shows only the walls in view", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const grid = Array.from({ length: 18 }, (_, r) =>
    Array.from({ length: 20 }, (_, c) => String(r * 20 + c + 1)));
  await page.route("**/api/v1/**", route => route.fulfill({
    json: route.request().url().includes("seat-projection") ? { grid, version: 1 } : [],
  }));
  await page.goto("/tests/browser/fixtures/exam-seating.html?demo=projection");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await click("座位圖");
  await click("暫停輪播");
  const chart = page.getByLabel("教室配置圖", { exact: true });
  await expect(chart.getByText("前方 · 黑板")).toBeVisible();
  await expect(chart.getByText("前門")).toHaveCount(0);
  const turn = async (direction: string, button = "下一段") => {
    await click(button);
    await expect(page.locator(`[data-motion="${direction}"] [data-projection]`)).toHaveCount(2);
    await expect(page.locator("[data-exiting]")).toHaveCount(0);
  };
  await turn("left");
  await expect(chart.getByText("前門")).toBeVisible();
  await turn("up");
  await expect(chart.getByText(/黑板|教室後方|前門|後門/)).toHaveCount(0);
  await expect(chart.getByText("↑ 第 1–6 排")).toBeVisible();
  await expect(chart.getByText("↓ 第 13–18 排")).toBeVisible();
  await turn("down", "上一段");
  await turn("right", "上一段");
  await turn("fade", "上一段");
  await expect(chart.getByText("後門")).toBeVisible();
  await expect(chart.getByText("教室後方")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await click("下一段");
  await expect(chart.getByText("前方 · 黑板")).toBeVisible();
  await expect(page.locator("[data-motion]")).toHaveCount(0);
});

test("projection spotlight finds duplicate names across pages and accepts full-width seats", async ({ page }) => {
  const grid = Array.from({ length: 10 }, (_, i) => [i === 0 || i === 9 ? "同名" : "考生" + i, null, false]);
  await page.route("**/api/v1/**", route => route.fulfill({
    json: route.request().url().includes("seat-projection") ? { grid, version: 1 } : [],
  }));
  await page.goto("/tests/browser/fixtures/exam-seating.html?demo=projection");
  await page.getByRole("button", { name: "搜尋學生" }).click();
  const field = page.getByRole("combobox");
  await expect(field).toBeFocused();
  await field.fill("不存在");
  await expect(page.getByText("找不到符合的座位")).toBeVisible();
  await field.fill("同名");
  await expect(page.getByRole("option")).toHaveCount(2);
  await field.press("ArrowDown");
  await field.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await expect(field).toBeVisible();
  await field.press("Enter");
  await expect(page.locator("#room-cell-10-1[data-highlight]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-highlight]")).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await field.fill("１－１");
  await expect(page.getByRole("option")).toHaveCount(1);
  await field.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await expect(field).toHaveValue("");
  await field.fill("１-１");
  await page.getByRole("option").click();
  await expect(page.locator("#room-cell-1-1[data-highlight]")).toBeVisible();
  await page.getByRole("button", { name: "取消標示" }).click();
  await expect(page.locator("[data-highlight]")).toHaveCount(0);
});

test("physical room settings default to patrol and preserve legacy check-in", async ({ page }) => {
  const writes: unknown[] = [];
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    if (request.method() === "PATCH") writes.push(request.postDataJSON());
    return route.fulfill({ json: request.url().includes("audience-options") ? [] : {} });
  });
  const url = "/tests/browser/fixtures/exam-seating.html?demo=prepare";
  await page.goto(url);
  const room = page.getByRole("region", { name: "實體考場設定" });
  const toggle = room.getByRole("switch", { name: "考試簽到" });
  await expect(room.getByRole("button", { name: "編輯座位表" })).toBeVisible();
  await expect(room.getByRole("radio")).toHaveCount(0);
  await toggle.click();
  await expect(room.getByRole("radio", { name: "監考人員巡場" })).toBeChecked();
  await expect(room.getByRole("radio")).toHaveCount(2);
  await expect.poll(() => writes.length).toBe(1);
  await room.getByRole("radio", { name: "學生自行簽到" }).click();
  await expect(room.getByRole("radiogroup", { name: "簽到佐證照片" })).toBeVisible();
  await expect.poll(() => writes.length).toBe(2);
  await toggle.click();
  await expect(room.getByRole("radio")).toHaveCount(0);
  await expect.poll(() => writes).toEqual([
    { attendance_check_enabled: true, attendance_patrol: true, attendance_proctor_only: true },
    { attendance_check_enabled: true, attendance_patrol: false, attendance_proctor_only: false },
    { attendance_check_enabled: false, attendance_patrol: false, attendance_proctor_only: false },
  ]);
  await page.goto(url + "&legacy");
  await expect(toggle).toHaveAccessibleDescription(/沿用舊設定/);
  await expect(room.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(room.getByRole("radio")).toHaveCount(2);
  expect(writes).toHaveLength(3);
});

test("projection preserves the clock or QR code until a seat is selected", async ({ page }) => {
  await page.goto("/tests/browser/fixtures/exam-seating.html?demo=projection&sample=1");
  const search = page.getByRole("button", { name: "搜尋學生" });
  const field = page.getByRole("combobox");
  const panel = page.locator("[data-panel]");
  for (const mode of ["clock", "qr"]) {
    if (mode === "qr") await page.getByRole("button", { name: "QR Code" }).click();
    await search.click();
    await field.fill("林品妍");
    await expect(panel).toHaveAttribute("data-panel", mode);
    await field.press("Escape");
    await expect(field).toHaveCount(0);
    await expect(panel).toHaveAttribute("data-panel", mode);
    await expect(page.locator("[data-seat-tile]")).toHaveCount(0);
  }
  await expect(page.getByText("123456")).toBeVisible();
  await page.keyboard.press("Control+k");
  await field.fill("林品妍");
  await field.press("Enter");
  await expect(panel).toHaveAttribute("data-panel", "seats");
  await expect(page.locator("[data-highlight]")).toContainText("林品妍");
});

test("projection preferences change the display and keep hints above the toolbar", async ({ page }, info) => {
  await page.goto("/tests/browser/fixtures/exam-seating.html?demo=projection&sample=1");
  const main = page.getByRole("main");
  const previous = await main.getAttribute("data-theme");
  const theme = page.getByRole("button", { name: /切換至.*模式/ });
  const language = page.getByRole("button", { name: "語言" });
  if (info.project.name === "desktop") {
    for (const button of [page.getByRole("button", { name: "搜尋學生" }), page.getByRole("button", { name: "座位圖" }), page.getByRole("button", { name: "QR Code" }), language, theme]) {
      await button.hover();
      const label = await button.getAttribute("aria-label");
      await expect(page.getByRole("tooltip")).toHaveText(label === "QR Code" ? "簽到／簽退" : label!);
      await expect(page.locator('[data-side="top"] [role="tooltip"]')).toBeAttached();
    }
  }
  await theme.click();
  await expect(main).toHaveAttribute("data-theme", previous === "dark" ? "light" : "dark");
  await language.click();
  await page.getByText("English", { exact: true }).click();
  await expect(page.getByRole("button", { name: "搜尋學生" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Find student" })).toBeVisible();
});
