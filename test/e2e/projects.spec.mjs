import { test, expect } from "@playwright/test";
import { openFresh, ready, design, settle, openProjects } from "./helpers.mjs";

const tri = [
  [0, -10],
  [8, 6],
  [-8, 6],
];

test("first start shows the original sample with no errors", async ({ page }) => {
  const errors = await openFresh(page);
  const d = await design(page);
  expect(d.name).toBe("Storm Club");
  expect(d.art?.[0]?.src).toMatch(/^data:image\/png/);
  await expect(page.locator("#stage canvas")).toBeVisible();
  expect(errors).toEqual([]);
});

test("an old version 1 draft is migrated and the old copy is kept", async ({ page }) => {
  const legacy = {
    name: "Old mug",
    diameter: 90,
    height: 100,
    glaze: "#33476f",
    layers: [{ name: "Tri", color: "#ff0000", depth: 2, points: tri, x: 0, y: 0, scale: 100 }],
  };
  await openFresh(page, { legacy });
  const d = await design(page);
  expect(d.name).toBe("Old mug");
  expect(d.layers).toHaveLength(1);
  expect(await page.evaluate(() => !!localStorage.getItem("clay-cup-studio-v1"))).toBe(true);
});

test("edits autosave, survive reload, and undo / redo", async ({ page }) => {
  await openFresh(page);
  const before = (await design(page)).layers.length;
  await page.click("#add");
  await settle(page);
  expect((await design(page)).layers).toHaveLength(before + 1);
  await page.click("#undo-design");
  expect((await design(page)).layers).toHaveLength(before);
  await page.click("#redo-design");
  await settle(page);
  await page.reload();
  await ready(page);
  expect((await design(page)).layers).toHaveLength(before + 1);
});

test("new projects never overwrite the current one; files round-trip", async ({ page }) => {
  await openFresh(page);
  await openProjects(page);
  await page.click("#blank");
  await expect(page.locator(".project-card")).toHaveCount(2);
  await expect(page.locator("#name")).toHaveValue("Untitled mug");
  await page.fill("#name", "Second mug");
  await settle(page);
  await expect(page.locator(".project-card strong")).toHaveText(["Second mug", "Storm Club"]);
  await expect(page.locator("#project-status")).toContainText("Saved");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#file-save")]);
  expect(download.suggestedFilename()).toBe("Second-mug.claycup.json");
  const file = await download.path();
  await page.setInputFiles("#file-open", file);
  await settle(page);
  await expect(page.locator(".project-card")).toHaveCount(3);
  // Switching back to the first project restores it.
  await page.locator(".project-card", { hasText: "Storm Club" }).click();
  await settle(page);
  expect((await design(page)).name).toBe("Storm Club");
});

test("duplicate makes an independent copy", async ({ page }) => {
  await openFresh(page);
  await openProjects(page);
  await page.click("#draft-duplicate");
  await expect(page.locator(".project-card")).toHaveCount(2);
  expect((await design(page)).name).toBe("Storm Club copy");
  await page.click("#add");
  await settle(page);
  await page
    .locator(".project-card")
    .filter({ has: page.locator("strong", { hasText: /^Storm Club$/ }) })
    .first()
    .click();
  await settle(page);
  expect((await design(page)).layers).toHaveLength(3);
});

test("first-run tour can be followed or skipped, and stays dismissed", async ({ page }) => {
  await openFresh(page, { tour: true });
  await expect(page.locator("#tour")).toBeVisible();
  await page.click("#tour-next");
  await page.click("#tour-next");
  await expect(page.locator("#clay")).toBeVisible();
  await page.click("#tour-skip");
  await expect(page.locator("#tour")).toBeHidden();
  await page.reload();
  await ready(page);
  await expect(page.locator("#tour")).toBeHidden();
});
