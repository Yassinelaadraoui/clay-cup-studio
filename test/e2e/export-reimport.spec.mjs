// Every export format is downloaded through the real Make › Export chooser and re-imported:
// always with the Three.js loaders in the browser, and in Blender too when BPY_PYTHON points at a
// Python that has `bpy` (pip install bpy) or at a Blender binary's Python.
import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { readFile, mkdir, copyFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { openFresh, design } from "./helpers.mjs";

// eslint-disable-next-line no-empty-pattern -- Playwright needs the fixtures object pattern
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "Export files do not depend on the viewport");
});

let loaderScript = null;
async function loaders(page) {
  loaderScript ??= (
    await build({
      entryPoints: [resolve("test/e2e/reimport-entry.mjs")],
      bundle: true,
      format: "iife",
      write: false,
      logLevel: "silent",
    })
  ).outputFiles[0].text;
  await page.addScriptTag({ content: loaderScript });
}
/** Download one export through the UI and return [path, bytes, filename]. */
async function exportVia(page, format) {
  await page.selectOption("#export-format", format);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-3d")]);
  const path = await download.path();
  return [path, await readFile(path), download.suggestedFilename()];
}
const reimport = (page, kind, bytes) =>
  page.evaluate(
    ([kind, b64]) => window.reimport[kind](Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))),
    [kind, bytes.toString("base64")],
  );
// Three's GLTFLoader turns spaces in node names into "_" (Blender keeps them as written).
const san = (n) => n.replace(/\s/g, "_");
const near = (v, e, tol, what) => expect(Math.abs(v - e), `${what}: ${v} vs ${e}`).toBeLessThanOrEqual(tol);

async function openExport(page) {
  await openFresh(page);
  // Test the handle artwork on its own: switch the handle finish to the artwork.
  await page.evaluate(() => {
    const app = globalThis.claycup.app;
    if (app.state.decal) app.state.decal.handleStyle = "art";
    if (Array.isArray(app.state.art)) app.state.handleStyle = "art";
    document.getElementById("diameter").dispatchEvent(new Event("change"));
  });
  await page.waitForTimeout(300);
  await page.click("[data-tab=guide]");
  await page.locator(".export-panel summary").click();
  await loaders(page);
}

test("whole-mug exports re-import with names, scale, orientation, normals and textures", async ({
  page,
}, info) => {
  await openExport(page);
  const d = await design(page);
  const H = d.height,
    D = d.diameter;
  const saved = {};

  // GLB and glTF: metres, Y-up, foot on the ground, named parts, packed artwork incl. the handle.
  for (const format of ["glb", "gltf"]) {
    const [path, bytes, name] = await exportVia(page, format);
    saved[format] = [path, name];
    const r = await reimport(page, "gltf", bytes);
    expect(r.other).toEqual([]);
    expect(r.cameras).toBe(0);
    const names = r.meshes.map((m) => m.name);
    expect(names).toEqual(expect.arrayContaining(["Mug_body", "Mug_handle", "Printed_artwork"]));
    d.layers.forEach((p, i) =>
      expect(names).toContain(san("Clay " + String(i + 1).padStart(2, "0") + " " + p.name)),
    );
    expect(names.some((n) => /pedestal/i.test(n))).toBe(false);
    near(r.box.min[1], 0, 1e-5, format + " foot on the ground");
    const body = r.meshes.find((m) => m.name === "Mug_body");
    near(body.box.size[1] * 1000, H, 0.05, format + " body height (mm)");
    near(body.box.size[0] * 1000, D, 0.05, format + " body diameter (mm)");
    expect(body.outward, "body wall normals face out").toBeGreaterThan(0.95);
    expect(r.meshes.find((m) => m.name === "Printed_artwork").map, "body artwork texture").toBeTruthy();
    expect(r.meshes.find((m) => m.name === "Mug_handle").map, "handle artwork texture").toBeTruthy();
    expect(r.meshes.find((m) => m.name === "Mug_handle").material).toBe("Handle artwork");
    for (const m of r.meshes.filter((m) => m.name.startsWith("Clay_") && !m.name.endsWith("join"))) {
      expect(m.normals).toBe(true);
      expect(m.volume, m.name + " winding").toBeGreaterThan(0);
      expect(m.agree, m.name + " normals agree with winding").toBeGreaterThan(0.95);
    }
  }

  // OBJ ZIP: millimetres, Y-up, every texture the .mtl names is in the ZIP.
  {
    const [path, bytes, name] = await exportVia(page, "obj");
    saved.obj = [path, name];
    const r = await reimport(page, "obj", bytes);
    expect(r.files).toEqual(
      expect.arrayContaining([expect.stringMatching(/\.obj$/), expect.stringMatching(/\.mtl$/)]),
    );
    expect(r.missing).toEqual([]);
    expect(r.meshes.some((m) => m.name.startsWith("Mug-body"))).toBe(true);
    expect(r.meshes.some((m) => m.name.startsWith("Clay-01"))).toBe(true);
    near(r.box.min[1], 0, 1e-3, "obj foot");
    const body = r.meshes.find((m) => m.name.startsWith("Mug-body"));
    near(body.box.size[1], H, 0.05, "obj body height (mm)");
    expect(body.outward).toBeGreaterThan(0.95);
    expect(r.meshes.filter((m) => m.map).length).toBeGreaterThan(0);
  }

  // STL: millimetres, Z-up, base on the ground, geometry only.
  {
    const [path, bytes, name] = await exportVia(page, "stl");
    saved.stl = [path, name];
    const r = await reimport(page, "stl", bytes);
    expect(r.triangles).toBeGreaterThan(1000);
    near(r.box.min[2], 0, 1e-3, "stl base");
    expect(r.box.size[2]).toBeGreaterThanOrEqual(H - 0.05);
    expect(r.box.size[2]).toBeLessThan(H + 40);
  }

  // Blender: the real importers and the GLB → .blend converter, when bpy is available.
  if (process.env.BPY_PYTHON) {
    const dir = info.outputPath("blender");
    await mkdir(dir, { recursive: true });
    const files = [];
    for (const [format, [path, name]] of Object.entries(saved)) {
      const target = resolve(
        dir,
        format === "obj" || format === "stl" ? name : name.replace(/(\.\w+)$/, "-handleart$1"),
      );
      await copyFile(path, target);
      files.push(target);
    }
    const report = resolve(dir, "blender-report.json");
    const run = await promisify(execFile)(
      process.env.BPY_PYTHON,
      [
        "scripts/check-blender.py",
        "--report",
        report,
        "--height",
        String(H),
        "--diameter",
        String(D),
        ...files,
      ],
      { timeout: 240_000 },
    ).catch((e) => e);
    const json = JSON.parse(await readFile(report, "utf8"));
    for (const r of json.results) expect(r.problems, r.label + ": " + run.stdout).toEqual([]);
    expect(json.results.map((r) => r.label)).toEqual(
      expect.arrayContaining(["glb", "gltf", "blend", "obj", "stl"]),
    );
  }
});

test("selected clay pieces export alone, lined up with the whole mug", async ({ page }) => {
  await openExport(page);
  const d = await design(page);
  expect(d.layers.length).toBeGreaterThan(1);
  const [, whole] = await exportVia(page, "glb");
  const all = await reimport(page, "gltf", whole);

  await page.check("#export-some");
  await expect(page.locator("#export-pieces input")).toHaveCount(d.layers.length);
  for (const box of await page.locator("#export-pieces input").all()) await box.uncheck();
  await page.locator("#export-pieces input").nth(1).check();
  const [, bytes, name] = await exportVia(page, "glb");
  expect(name).toMatch(/-pieces\.glb$/);
  const r = await reimport(page, "gltf", bytes);
  const want = san("Clay 02 " + d.layers[1].name);
  expect(r.meshes.map((m) => m.name).filter((n) => !n.endsWith("join"))).toEqual([want]);
  // Same place as in the whole-mug file, so the two can be combined in Blender.
  const a = all.meshes.find((m) => m.name === want).box,
    b = r.meshes.find((m) => m.name === want).box;
  for (let k = 0; k < 3; k++) near(a.min[k], b.min[k], 1e-6, "piece position");

  await page.locator("#export-pieces input").nth(1).uncheck();
  await page.click("#export-3d");
  await expect(page.locator("#export-status")).toContainText("Choose at least one clay piece");
  await expect(page.locator("#export-format-note")).not.toBeEmpty();
});
