import { test, expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { openFresh, design, settle } from "./helpers.mjs";

/** Write a test picture: a coloured disc on a white, coloured or transparent background. */
async function picture(page, name, { bg = "#ffffff", w = 300, h = 200 } = {}) {
  const url = await page.evaluate(
    ({ bg, w, h }) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      if (bg !== "transparent") {
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);
      }
      g.fillStyle = "#d03050";
      g.beginPath();
      g.arc(w / 2, h / 2, Math.min(w, h) * 0.3, 0, Math.PI * 2);
      g.fill();
      return c.toDataURL("image/png");
    },
    { bg, w, h },
  );
  const file = test.info().outputPath(name + ".png");
  await writeFile(file, Buffer.from(url.split(",")[1], "base64"));
  return file;
}

/** RGBA of the flat wrap view at a design point (x around, y down, mm). */
const wrapPixel = (page, x, y) =>
  page.evaluate(
    ([x, y]) => {
      const c = document.getElementById("wrap-view"),
        s = globalThis.claycup.surface();
      const k = c.width / s.circumference,
        u = Math.round((x + s.circumference / 2) * k),
        v = Math.round(22 + (s.top + y) * k);
      return Array.from(c.getContext("2d").getImageData(u, v, 1, 1).data);
    },
    [x, y],
  );

test("every vessel in the library changes the real mug geometry", async ({ page }) => {
  const errors = await openFresh(page);
  const kinds = await page.$$eval("[data-vessel]", (b) => b.map((x) => x.dataset.vessel));
  expect(kinds).toEqual(["straight", "tapered", "belly", "latte", "teacup"]);
  const seen = new Set();
  for (const kind of kinds) {
    await page.click(`[data-vessel=${kind}]`);
    const d = await design(page);
    expect(d.vessel).toBe(kind);
    const profile = await page.evaluate(() => {
      const s = globalThis.claycup.surface();
      return [s.radiusAt(s.top), s.radiusAt(0), s.radiusAt(s.bottom), s.top - s.bottom].map((v) =>
        v.toFixed(1),
      );
    });
    seen.add(profile.join());
    await expect(page.locator(`[data-vessel=${kind}]`)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#vessel-note")).toContainText(
      kind === "belly" || kind === "teacup" ? /placement reference/ : /exactly|true-size/,
    );
  }
  expect(seen.size).toBe(5);
  for (const h of ["d", "sculpt", "none", "loop"]) {
    await page.click(`[data-handle=${h}]`);
    await settle(page);
    expect((await design(page)).handle).toBe(h);
    const roles = await page.evaluate(() => globalThis.claycup.roles());
    expect(roles.includes("handle")).toBe(h !== "none");
  }
  // Undo walks back through the shape changes.
  await settle(page);
  await page.click("#undo-design");
  expect((await design(page)).handle).toBe("none");
  expect(errors).toEqual([]);
});

test("several artwork layers: add, hide, reorder, crop, rotate and reset", async ({ page }) => {
  await openFresh(page);
  await page.click("[data-vessel=tapered]");
  await page.setInputFiles("#art-upload", await picture(page, "wide", { w: 400, h: 200 }));
  await expect(page.locator(".art-row")).toHaveCount(2);
  await expect.poll(async () => (await design(page)).art.length).toBe(2);
  let d = await design(page);
  expect(d.art).toHaveLength(2);
  const added = d.art[1];
  expect(added.width / added.height).toBeCloseTo(2, 5);
  // crop the right half away: ratio becomes 1:1 and the original is kept
  await page.evaluate(() => (document.querySelector(".crop").open = true));
  await page.locator("#crop-r").fill("50");
  d = await design(page);
  expect(d.art[1].width / d.art[1].height).toBeCloseTo(1, 5);
  expect(d.art[1].src).toBe(added.src);
  await page.locator("#art-rot").fill("30");
  expect((await design(page)).art[1].rotation).toBe(30);
  await page.click("#art-reset");
  d = await design(page);
  expect(d.art[1].crop).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  expect(d.art[1].rotation).toBe(0);
  // reorder: send the new layer behind the first one, then hide it
  await page.locator(".art-row").first().getByRole("button", { name: /^Send/ }).click();
  d = await design(page);
  expect(d.art[0].id).toBe(added.id);
  await page.getByRole("button", { name: "Hide " + added.name }).click();
  expect((await design(page)).art[0].hidden).toBe(true);
  // remove, then undo brings it back
  await settle(page);
  page.once("dialog", (dlg) => dlg.accept());
  await page.locator(".art-row").last().locator(".art-pick").click();
  await page.click("#art-remove");
  expect((await design(page)).art).toHaveLength(1);
  await settle(page);
  await page.click("#undo-design");
  expect((await design(page)).art).toHaveLength(2);
});

test("white, coloured and transparent backgrounds; removal is reversible", async ({ page }) => {
  await openFresh(page);
  await page.click("[data-vessel=straight]");
  // Hide the sample so the glaze shows behind the new picture.
  await page.getByRole("button", { name: "Hide Storm Club" }).click();
  for (const bg of ["#ffffff", "#3a7d44", "transparent"]) {
    await page.setInputFiles("#art-upload", await picture(page, "bg" + bg.slice(1), { bg }));
    const a = (await design(page)).art.at(-1);
    // a point inside the picture, near its corner (background, not the disc)
    const corner = [a.x - a.width / 2 + 2, a.y - a.height / 2 + 2];
    await page.evaluate(() => (document.querySelector(".crop").open = true));
    await page.locator("#art-knockout").fill("30");
    await page.waitForTimeout(150);
    const glaze = (await design(page)).glaze;
    const px = await wrapPixel(page, ...corner);
    const rgb = [1, 3, 5].map((i) => parseInt(glaze.slice(i, i + 2), 16));
    // background removed -> the glaze shows through
    expect(Math.max(...px.slice(0, 3).map((v, i) => Math.abs(v - rgb[i])))).toBeLessThan(12);
    // the disc in the middle is kept
    // (3 mm off centre, clear of the front-centre guide line)
    const mid = await wrapPixel(page, a.x + 3, a.y);
    expect(mid[0]).toBeGreaterThan(180);
    expect(mid[1]).toBeLessThan(90);
    await page.click("#art-reset");
    expect((await design(page)).art.at(-1).knockout).toBe(0);
    await page.getByRole("button", { name: /^Hide bg/ }).click();
  }
});

test("dragging on the flat wrap view moves the picture around the mug", async ({ page }) => {
  await openFresh(page);
  const before = (await design(page)).art[0];
  await page.locator("#wrap-view").scrollIntoViewIfNeeded();
  const box = await page.locator("#wrap-view").boundingBox();
  const k = await page.evaluate(
    () =>
      document.getElementById("wrap-view").getBoundingClientRect().width /
      globalThis.claycup.surface().circumference,
  );
  const sx = box.x + box.width / 2 + before.x * k,
    sy = box.y + box.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 20 * k, sy + 4 * k, { steps: 5 });
  await page.mouse.up();
  const after = (await design(page)).art[0];
  expect(after.x - before.x).toBeCloseTo(20, 0);
  expect(after.y - before.y).toBeCloseTo(4, 0);
  // keyboard nudge
  await page.locator("#wrap-view").focus();
  await page.keyboard.press("ArrowLeft");
  expect((await design(page)).art[0].x).toBeCloseTo(after.x - 1, 5);
  // seam can move and go back to the handle
  await page.locator("#art-seam").fill("0");
  expect((await design(page)).seam).toBe(0);
  await page.click("#art-seam-handle");
  expect((await design(page)).seam).toBeUndefined();
});

test("starter designs open as new projects and the portrait is replaced in one step", async ({ page }) => {
  await openFresh(page);
  await page.locator(".starter-panel summary").click();
  const names = await page.$$eval(".starter strong", (s) => s.map((x) => x.textContent));
  expect(names).toHaveLength(5);
  for (const [i, name] of names.entries()) {
    await page.locator(".starter").nth(i).click();
    await expect(page.locator("#name")).toHaveValue(name);
    const d = await design(page);
    expect(d.art[0].name).toMatch(/replace me/);
    expect(d.layers.length).toBeGreaterThan(1);
  }
  const d = await design(page);
  expect(d.handle).toBe("sculpt");
  expect(d.layers.some((p) => p.surface === "handle")).toBe(true);
  const portrait = d.art[0];
  await page.setInputFiles("#art-replace", await picture(page, "mine", { w: 200, h: 300 }));
  await expect.poll(async () => (await design(page)).art[0].src).not.toBe(portrait.src);
  const after = (await design(page)).art[0];
  expect(after.x).toBe(portrait.x);
  expect(after.y).toBe(portrait.y);
  expect(after.height).toBeCloseTo(portrait.height, 5);
  expect(after.width / after.height).toBeCloseTo(200 / 300, 5);
  await settle(page);
  // The sample project and every starter are separate projects.
  await page.evaluate(() => (document.querySelector(".projects").open = true));
  await expect(page.locator("#project-count")).toContainText("6");
});

test("an old single-artwork design opens with its picture as a layer", async ({ page }) => {
  const legacy = {
    name: "Old art mug",
    diameter: 90,
    height: 100,
    glaze: "#33476f",
    layers: [],
  };
  await openFresh(page, { legacy });
  const src = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 20;
    c.getContext("2d").fillRect(0, 0, 10, 10);
    return c.toDataURL("image/png");
  });
  await openFresh(page, {
    legacy: {
      ...legacy,
      decal: { src, width: 60, height: 60, x: 5, y: 0, wrap: true, handleStyle: "glaze" },
    },
  });
  const d = await design(page);
  expect(d.art).toHaveLength(1);
  expect(d.art[0].fill).toBe("wrap");
  expect(d.art[0].x).toBe(5);
  expect(d.handleStyle).toBe("glaze");
});
