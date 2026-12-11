import { test, expect } from "@playwright/test";
import { stat } from "node:fs/promises";
import { openFresh } from "./helpers.mjs";

test("every 3D export format downloads a non-empty file", async ({ page }) => {
  await openFresh(page);
  await page.click("[data-tab=guide]");
  await page.locator(".export-panel summary").click();
  for (const [format, ext] of [
    ["glb", ".glb"],
    ["gltf", ".gltf"],
    ["obj", "-obj.zip"],
    ["stl", ".stl"],
  ]) {
    await page.selectOption("#export-format", format);
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-3d")]);
    expect(download.suggestedFilename()).toBe("Storm-Club" + ext);
    const { size } = await stat(await download.path());
    expect(size).toBeGreaterThan(1000);
  }
});

test("the print guide builds with decoded artwork", async ({ page }) => {
  await openFresh(page);
  await page.evaluate(() => (window.print = () => {}));
  await page.click("[data-tab=guide]");
  await page.click("#print2");
  await expect(page.locator("#notice")).toContainText("Print guide ready");
  const images = await page.$$eval("#paper img", (imgs) => imgs.map((i) => i.complete && i.naturalWidth > 0));
  expect(images.length).toBeGreaterThan(2);
  expect(images.every(Boolean)).toBe(true);
  await expect(page.locator("#paper")).toContainText("50 mm");
});
