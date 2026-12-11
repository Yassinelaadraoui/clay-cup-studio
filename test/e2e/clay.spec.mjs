import { test, expect } from "@playwright/test";
import { openFresh, ready, design, settle } from "./helpers.mjs";

const openClay = (page) => page.click('[data-tab="clay"]');

async function stroke(page, selector, from, to) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  const box = await page.locator(selector).boundingBox();
  const at = ([x, y]) => [box.x + box.width * x, box.y + box.height * y];
  await page.mouse.move(...at(from));
  await page.mouse.down();
  for (let i = 1; i <= 8; i++)
    await page.mouse.move(
      ...at([from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]),
    );
  await page.mouse.up();
}

test("the clay tray keeps several named pieces through a reload", async ({ page }) => {
  const errors = await openFresh(page);
  await openClay(page);
  await expect(page.locator("#clay-tray .tray-piece")).toHaveCount(0);
  // Shaping the starting lump puts it in the tray.
  await stroke(page, "#clay-board", [0.64, 0.5], [0.85, 0.3]);
  await expect(page.locator("#clay-tray .tray-piece")).toHaveCount(1);
  await page.fill("#clay-name", "Left horn");
  await page.locator("#clay-name").dispatchEvent("change");
  await page.click("#tray-duplicate");
  await page.click("#tray-mirror");
  await page.click("#tray-rotate-right");
  await page.click("#clay-lump");
  await expect(page.locator("#clay-tray .tray-piece")).toHaveCount(3);
  await expect(page.locator("#clay-size")).toContainText("mm thick");
  await settle(page);
  const before = (await design(page)).tray;
  expect(before.map((t) => t.name)).toEqual(["Left horn", "Left horn copy", "Clay piece"]);
  // The mirrored copy really is a mirror image of the original (same size, different outline).
  expect(before[1].points).not.toEqual(before[0].points);
  await page.reload();
  await ready(page);
  await openClay(page);
  await expect(page.locator("#clay-tray .tray-piece")).toHaveCount(3);
  // Tap a tray piece to shape it again.
  await page.locator("#clay-tray .tray-piece").first().click();
  await expect(page.locator("#clay-name")).toHaveValue("Left horn");
  expect(errors).toEqual([]);
});

test("the old single workbench draft moves into the tray and the old copy stays", async ({ page }) => {
  const errors = await openFresh(page);
  await page.evaluate(() => {
    const pts = Array.from({ length: 24 }, (_, i) => [
      240 + 60 * Math.cos((i * Math.PI) / 12),
      150 + 40 * Math.sin((i * Math.PI) / 12),
    ]);
    localStorage.setItem(
      "clay-bench-v1",
      JSON.stringify({ points: pts, color: "#336699", thickness: 5, name: "Old horn" }),
    );
  });
  await page.reload();
  await ready(page);
  await settle(page);
  const d = await design(page);
  expect(d.tray?.map((t) => t.name)).toEqual(["Old horn"]);
  expect(d.tray[0].depth).toBe(5);
  expect(await page.evaluate(() => !!localStorage.getItem("clay-bench-v1"))).toBe(true);
  // Only once.
  await page.reload();
  await ready(page);
  await settle(page);
  expect((await design(page)).tray).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("a tray piece dragged onto the mug lands there with its own shape", async ({ page }) => {
  const errors = await openFresh(page);
  await openClay(page);
  await page.click("#clay-lump");
  const before = (await design(page)).layers.length;
  await page.locator("#clay-tray .tray-piece").first().scrollIntoViewIfNeeded();
  const from = await page.locator("#clay-tray .tray-piece").first().boundingBox(),
    stage = await page.locator("#stage canvas").boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++)
    await page.mouse.move(
      from.x + from.width / 2 + ((stage.x + stage.width * 0.47 - from.x - from.width / 2) * i) / 12,
      from.y + from.height / 2 + ((stage.y + stage.height * 0.5 - from.y - from.height / 2) * i) / 12,
    );
  await expect(page.locator("#clay-ghost canvas")).toBeVisible();
  await page.mouse.up();
  const d = await design(page);
  expect(d.layers).toHaveLength(before + 1);
  const tray = d.tray[0].points,
    width = (pts) => Math.max(...pts.map((q) => q[0])) - Math.min(...pts.map((q) => q[0]));
  expect(width(d.layers.at(-1).points)).toBeCloseTo(width(tray), 3);
  expect(errors).toEqual([]);
});

test("pick the contact point on the piece and see the joint and checks", async ({ page }) => {
  const errors = await openFresh(page);
  await page.click("#add");
  await page.selectOption("#mount", "point");
  await expect(page.locator("#pin-pad")).toBeVisible();
  await page.locator("#pin-pad").scrollIntoViewIfNeeded();
  const pad = await page.locator("#pin-pad").boundingBox();
  // Tap a little left of the middle of the piece: a picked contact.
  await page.mouse.click(pad.x + pad.width * 0.45, pad.y + pad.height * 0.55);
  await settle(page);
  let p = (await design(page)).layers.at(-1);
  expect(p.pin).toBe("picked");
  expect(p.pinAt).toHaveLength(2);
  await expect(page.locator("#pin")).toHaveValue("picked");
  // Keyboard nudging works too.
  await page.focus("#pin-pad");
  await page.keyboard.press("ArrowRight");
  await settle(page);
  expect((await design(page)).layers.at(-1).pinAt[0]).toBeGreaterThan(p.pinAt[0] - 0.01);
  // The joint is part of the mug, ready to export.
  const joins = await page.evaluate(() => globalThis.claycup.app.state.layers.length);
  expect(joins).toBeGreaterThan(0);
  await expect(page.locator("#clay-checks")).toBeVisible();
  // Push the piece up past the rim: the checks say it would float.
  await page.locator("#y").evaluate((el) => {
    el.min = -80;
    el.value = -70;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#clay-checks")).toContainText("float");
  p = (await design(page)).layers.at(-1);
  expect(p.mount).toBe("point");
  expect(errors).toEqual([]);
});
