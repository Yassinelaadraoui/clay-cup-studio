import { test, expect } from "@playwright/test";
import { openFresh, design, settle } from "./helpers.mjs";

// Simulated touch through the Chrome DevTools protocol. This is not a physical tablet test.
async function touch(page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, points) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })),
    });
  return {
    async drag(from, to, steps = 12) {
      await send("touchStart", [from]);
      for (let i = 1; i <= steps; i++)
        await send("touchMove", [
          [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps],
        ]);
      await send("touchEnd", []);
    },
    async pinch(center, from, to, steps = 10) {
      const at = (d) => [
        [center[0] - d, center[1]],
        [center[0] + d, center[1]],
      ];
      await send("touchStart", at(from));
      for (let i = 1; i <= steps; i++) await send("touchMove", at(from + ((to - from) * i) / steps));
      await send("touchEnd", []);
    },
  };
}
const stageBox = async (page) => page.locator("#stage canvas").boundingBox();

test.beforeEach(async ({ page, hasTouch }) => {
  test.skip(!hasTouch, "touch projects only");
  await openFresh(page);
  // Put a flush piece on the front so it is easy to hit.
  await page.click("#add");
  await settle(page);
  await page.click("#front");
});

test("tap selects a piece; dragging it moves it; undo puts it back", async ({ page }) => {
  const i = (await design(page)).layers.length - 1;
  const at = await page.evaluate((i) => globalThis.claycup.screenPointOfLayer(i), i);
  expect(at).toBeTruthy();
  const t = await touch(page);
  await page.touchscreen.tap(at.x, at.y);
  expect(await page.evaluate(() => globalThis.claycup.app.selected)).toBe(i);
  const before = (await design(page)).layers[i];
  await t.drag([at.x, at.y], [at.x + 60, at.y + 25]);
  await settle(page);
  const after = (await design(page)).layers[i];
  expect(after.x).toBeGreaterThan(before.x + 5);
  expect(after.y).toBeGreaterThan(before.y + 3);
  await page.click("#undo-design");
  const undone = (await design(page)).layers[i];
  expect([undone.x, undone.y]).toEqual([before.x, before.y]);
});

test("dragging bare glaze turns the mug, pinch zooms, reset view restores", async ({ page }) => {
  const box = await stageBox(page);
  const t = await touch(page);
  const start = await page.evaluate(() => globalThis.claycup.viewState());
  // Near the top-left corner of the view there is only background.
  await t.drag([box.x + 40, box.y + 40], [box.x + 240, box.y + 40]);
  const turned = await page.evaluate(() => globalThis.claycup.viewState());
  expect(Math.abs(turned.azimuth - start.azimuth)).toBeGreaterThan(0.2);
  const layers = (await design(page)).layers.map((p) => [p.x, p.y]);
  await t.pinch([box.x + box.width / 2, box.y + box.height / 2], 40, 140);
  const zoomed = await page.evaluate(() => globalThis.claycup.viewState());
  expect(zoomed.distance).toBeLessThan(turned.distance - 5);
  expect((await design(page)).layers.map((p) => [p.x, p.y])).toEqual(layers);
  await page.click("#reset-view");
  const reset = await page.evaluate(() => globalThis.claycup.viewState());
  expect(Math.abs(reset.azimuth - 0.26)).toBeLessThan(0.01);
});
