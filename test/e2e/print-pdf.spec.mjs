// The print guide is checked on the real saved PDF: Chromium prints it (background graphics OFF,
// as many home printers default), pdf.js renders every page, and the pixels are measured.
import { test, expect } from "@playwright/test";
import { openFresh } from "./helpers.mjs";
import { measurePdf } from "./pdf.mjs";

// eslint-disable-next-line no-empty-pattern -- Playwright needs the fixtures object pattern
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "Printing does not depend on the viewport");
});

const PAGE_PT = { a4: [595.3, 841.9], letter: [612, 792] };

/** Change the design in the page, then redraw the mug through the normal size control. */
async function edit(page, fn, arg) {
  await page.evaluate(
    ([body, arg]) => {
      const app = globalThis.claycup.app;
      new Function("app", "arg", body)(app, arg);
      document.getElementById("diameter").value = app.state.diameter;
      document.getElementById("height").value = app.state.height;
      document.getElementById("diameter").dispatchEvent(new Event("change"));
    },
    [fn, arg],
  );
}
/** Prepare the guide (as the Print button does, waiting for images) and save it as a PDF. */
async function savePdf(page, paper, prepare = "") {
  await page.evaluate((paper) => {
    globalThis.claycup.app.state.guide = { paper, notes: "Stoneware, navy underglaze" };
  }, paper);
  await page.evaluate(`globalThis.claycupPrint.preparePrint(${prepare || ""})`);
  return page.pdf({ preferCSSPageSize: true, printBackground: false });
}
const near = (value, expected, tol, what) =>
  expect(Math.abs(value - expected), `${what}: ${value} should be ${expected} ±${tol}`).toBeLessThanOrEqual(
    tol,
  );
const hasRun = (pages, mm, tol = 0.6) => pages.some((p) => p.darkRuns.some((r) => Math.abs(r - mm) <= tol));

/** Checks every guide must pass. */
function checkCommon(pages, paper) {
  expect(pages.length).toBeGreaterThan(1);
  for (const [i, p] of pages.entries()) {
    near(p.widthPt, PAGE_PT[paper][0], 1, "page width");
    near(p.heightPt, PAGE_PT[paper][1], 1, "page height");
    expect(p.ink, `page ${i + 1} is blank`).toBeGreaterThan(0.003);
  }
  // The calibration line really prints 50 mm long.
  near(pages[0].blackRun, 50, 0.4, "calibration line");
  expect(pages[0].text).toContain("50 mm");
  expect(pages[0].text).toContain("Build plan");
  expect(pages[0].text).toContain("100%");
}

for (const paper of ["a4", "letter"]) {
  test(`sample mug guide on ${paper}: calibration, multi-strip wrap with artwork, cutouts`, async ({
    page,
    browser,
  }) => {
    await openFresh(page);
    // The real Print button path, with the browser print dialog stubbed out.
    await page.evaluate(() => (window.print = () => {}));
    await page.click("[data-tab=guide]");
    await page.selectOption("#print-paper", paper);
    await expect.poll(() => page.evaluate(() => globalThis.claycup.app.state.guide?.paper)).toBe(paper);
    await page.click("#print2");
    await expect(page.locator(`#paper[data-ready][data-paper=${paper}]`)).toHaveCount(1);
    const strips = await page.$$eval("#paper .strip", (s) => s.map((x) => +x.dataset.widthMm));
    expect(strips.length).toBeGreaterThan(1);
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: false });
    const pages = await measurePdf(browser, pdf);
    checkCommon(pages, paper);
    const all = pages.map((p) => p.text).join(" ");
    for (const s of ["Materials and colour notes", "Reference views", "Placement map", "Clay cutouts"])
      expect(all).toContain(s);
    expect(all).toContain("Artwork strips · actual size");
    expect(all).toContain("Strip " + strips.length + " of " + strips.length);
    // Each strip prints at its stated width, and the artwork itself is on the paper in colour.
    for (const w of strips) expect(hasRun(pages, w), `no ${w} mm strip edge printed`).toBe(true);
    const stripPages = pages.filter((p) => /Strip \d of/.test(p.text));
    expect(stripPages.some((p) => p.colour > 0.05)).toBe(true);
  });
}

test("a wide mug wraps onto three strips on A4", async ({ page, browser }) => {
  await openFresh(page);
  await edit(page, "app.state.diameter = 130; app.state.height = 120;");
  const pdf = await savePdf(page, "a4");
  const strips = await page.$$eval("#paper .strip", (s) => s.map((x) => +x.dataset.widthMm));
  expect(strips).toHaveLength(3);
  near(
    strips.reduce((a, b) => a + b, 0),
    Math.PI * 130,
    0.01,
    "strips add up to the circumference",
  );
  const pages = await measurePdf(browser, pdf);
  checkCommon(pages, "a4");
  for (const w of strips) expect(hasRun(pages, w)).toBe(true);
});

test("a blank project with no art and no clay still prints a useful guide with no blank pages", async ({
  page,
  browser,
}) => {
  await openFresh(page);
  await edit(page, "delete app.state.decal; delete app.state.art; app.state.layers = [];");
  const pdf = await savePdf(page, "letter");
  const pages = await measurePdf(browser, pdf);
  checkCommon(pages, "letter");
  const all = pages.map((p) => p.text).join(" ");
  expect(all).not.toContain("Artwork strips");
  expect(all).toContain("No clay pieces");
});

test("custom clay prints as an actual-size cutout", async ({ page, browser }) => {
  await openFresh(page);
  // A 40 x 18 mm hand-drawn piece at 125% = 50 x 22.5 mm, attached by its tail.
  await edit(
    page,
    `app.state.layers = [{ name: "Custom horn", color: "#7a4b9c", depth: 3, x: 0, y: 0, base: 0, scale: 125,
      mount: "point", pin: "bottom", lean: 40, turn: 0,
      points: [[-20,-9],[20,-9],[20,9],[4,9],[0,6],[-4,9],[-20,9]] }];`,
  );
  const pdf = await savePdf(page, "a4");
  const pages = await measurePdf(browser, pdf);
  checkCommon(pages, "a4");
  const cut = pages.find((p) => p.text.includes("Clay cutouts"));
  expect(cut, "cutout page").toBeTruthy();
  expect(cut.text).toMatch(/50\D{0,8}22\.5 mm/);
  // The top edge of the cutout outline is exactly 50 mm on paper.
  expect(cut.darkRuns.some((r) => Math.abs(r - 50) <= 0.6)).toBe(true);
});

test("a pale background-only wrap gets a visible outline and label", async ({ page, browser }) => {
  await openFresh(page);
  const src = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 300;
    c.height = 200;
    const g = c.getContext("2d");
    g.fillStyle = "#fbf8f3";
    g.fillRect(0, 0, 300, 200);
    return c.toDataURL("image/png");
  });
  await edit(
    page,
    `app.state.decal = { src: arg, width: 132, height: 88, x: 0, y: 0, wrap: true }; app.state.layers = [];`,
    src,
  );
  await page.waitForFunction(() => globalThis.claycup.app.state.decal);
  const pdf = await savePdf(page, "a4");
  const widths = await page.$$eval("#paper .strip", (s) => s.map((x) => +x.dataset.widthMm));
  expect(widths.length).toBeGreaterThan(0);
  const pages = await measurePdf(browser, pdf);
  checkCommon(pages, "a4");
  const strip = pages.find((p) => p.text.includes("Strip 1 of"));
  expect(strip.text).toContain("pale background only");
  expect(hasRun([strip], widths[0])).toBe(true);
});

/** A straight taper: rim radius 45 mm, foot 35 mm, 90 mm tall (simulated if the vessel is not built in). */
const TAPER = `{ surface: (() => {
  const top = 45, foot = 35, h = 90, q = h / 2;
  const radiusAt = (y) => foot + ((y + q) / h) * (top - foot);
  return { kind: "tapered", height: h, top: q, bottom: -q, refRadius: 40, radiusAt,
    circumference: 2 * Math.PI * 40, printBand: { top: q - 3, bottom: -q + 3 }, developable: true, handle: null };
})() }`;
test("a tapered mug prints an exact curved (sector) transfer", async ({ page, browser }) => {
  await openFresh(page);
  const pdf = await savePdf(page, "a4", TAPER);
  const shapes = await page.$$eval("#paper .strip", (s) => s.map((x) => x.dataset.shape));
  expect(shapes.length).toBeGreaterThan(0);
  expect(shapes.every((s) => s === "sector")).toBe(true);
  const pages = await measurePdf(browser, pdf);
  checkCommon(pages, "a4");
  const all = pages.map((p) => p.text).join(" ");
  expect(all).toContain("curved transfer");
  expect(all).toContain("Artwork strips · actual size");
  expect(pages.filter((p) => p.text.includes("curved transfer")).some((p) => p.colour > 0.03)).toBe(true);
});

test("a rounded belly never claims actual-size strips", async ({ page, browser }) => {
  await openFresh(page);
  const belly = `{ surface: (() => {
    const h = 90, q = h / 2, radiusAt = (y) => 38 + 6 * Math.cos((y / q) * (Math.PI / 2));
    return { kind: "belly", height: h, top: q, bottom: -q, refRadius: 44, radiusAt,
      circumference: 2 * Math.PI * 44, printBand: { top: q - 4, bottom: -q + 4 }, developable: false, handle: null };
  })() }`;
  const pdf = await savePdf(page, "a4", belly);
  const pages = await measurePdf(browser, pdf);
  checkCommon(pages, "a4");
  const all = pages.map((p) => p.text).join(" ");
  expect(all).toContain("Artwork strips · placement reference");
  expect(all).not.toMatch(/Strip \d+ of \d+[^·]*· actual size/);
  expect(all).not.toContain("Artwork strips · actual size");
});
