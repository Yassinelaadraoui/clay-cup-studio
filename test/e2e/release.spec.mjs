import { test, expect } from "@playwright/test";
import { stat } from "node:fs/promises";
import { openFresh, ready, design, settle, openProjects } from "./helpers.mjs";

// The release gate from the brief, run end to end in one browser session:
// create a mug, change its shape, import a portrait, wrap it, pick a handle finish, sculpt a custom
// part, preview it in 3D, attach it by the tail, save, reload, print and export.
test("release workflow: from a blank mug to a printed guide and a GLB", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one full run is enough");
  const errors = await openFresh(page);

  // 1. New mug, real dimensions, and a different vessel shape when the library offers one.
  await openProjects(page);
  await page.click("#blank");
  await expect(page.locator(".project-card")).toHaveCount(2);
  await page.fill("#name", "Release mug");
  await page.locator("details.shape-panel").evaluate((d) => (d.open = true));
  // Pick the shape first (it sets that shape's starting size), then type the real dimensions.
  await page.click("[data-vessel=tapered]");
  expect((await design(page)).vessel).toBe("tapered");
  await page.fill("#diameter", "88");
  await page.locator("#diameter").dispatchEvent("change");
  await page.fill("#height", "100");
  await page.locator("#height").dispatchEvent("change");

  // 2. Import a portrait with a transparent background; it wraps by default.
  const portrait = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 640;
    const g = c.getContext("2d");
    g.fillStyle = "#e85d75";
    g.beginPath();
    g.ellipse(240, 260, 150, 190, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#2b3d68";
    g.fillRect(170, 220, 40, 30);
    g.fillRect(270, 220, 40, 30);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.setInputFiles("#art-upload", {
    name: "portrait.png",
    mimeType: "image/png",
    buffer: Buffer.from(portrait, "base64"),
  });
  await expect(page.locator("#art-controls")).toBeVisible();
  // 3. Artwork on the handle too.
  await page.selectOption("#handle-style", "art");

  // 4. Sculpt a custom part on the workbench and place it.
  await page.click('[data-tab="clay"]');
  const board = await page.locator("#clay-board").boundingBox();
  await page.mouse.move(board.x + board.width * 0.62, board.y + board.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(board.x + board.width * 0.8, board.y + board.height * 0.25, { steps: 8 });
  await page.mouse.up();
  await page.fill("#clay-name", "Tail bolt");
  await page.locator("#clay-name").dispatchEvent("input");
  // 5. 3D preview of the piece before placing it.
  await page.click("#clay-3d-mode");
  await expect(page.locator("#clay-3d canvas")).toBeVisible();
  await expect(page.locator("#clay-preview-dims")).toContainText("mm thick");
  await page.click("#clay-2d-mode");
  await page.click("#clay-place");
  await settle(page);
  let d = await design(page);
  const index = d.layers.findIndex((p) => p.name === "Tail bolt");
  expect(index).toBeGreaterThanOrEqual(0);

  // 6. Attach it by its tail at one point, tilted out.
  await page.click('[data-tab="pieces"]');
  await page.locator("#layers button", { hasText: "Tail bolt" }).click();
  await page.selectOption("#mount", "point");
  await page.selectOption("#pin", "bottom");
  await page.locator("#lean").fill("60");
  await page.locator("#lean").dispatchEvent("input");
  await settle(page);

  // 7. Saved: reload and everything is still there.
  await page.reload();
  await ready(page);
  d = await design(page);
  expect(d.name).toBe("Release mug");
  expect([d.diameter, d.height]).toEqual([88, 100]);
  expect(d.handleStyle).toBe("art");
  const bolt = d.layers.find((p) => p.name === "Tail bolt");
  expect([bolt.mount, bolt.pin, bolt.lean]).toEqual(["point", "bottom", 60]);

  // 8. Print: the guide is built with decoded images and saves as a multi-page PDF.
  await page.click('[data-tab="guide"]');
  await page.evaluate(() => (window.print = () => {}));
  await page.click("#print2");
  await expect(page.locator("#notice")).toContainText("ready");
  await page.emulateMedia({ media: "print" });
  const pdf = await page.pdf({ format: "A4", preferCSSPageSize: true });
  await page.emulateMedia({ media: "screen" });
  expect((pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length).toBeGreaterThan(1);

  // 9. Export the whole mug as GLB.
  await page.locator(".export-panel").evaluate((d) => (d.open = true));
  await page.selectOption("#export-format", "glb");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-3d")]);
  expect(download.suggestedFilename()).toBe("Release-mug.glb");
  expect((await stat(await download.path())).size).toBeGreaterThan(5000);
  expect(errors).toEqual([]);
});
