// Render a saved PDF to pixels with pdf.js inside the test browser and measure what was printed.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const ORIGIN = "https://pdf-check.test";
const files = {
  "/pdf.mjs": "node_modules/pdfjs-dist/build/pdf.mjs",
  "/pdf.worker.mjs": "node_modules/pdfjs-dist/build/pdf.worker.mjs",
};

/**
 * Rasterise every page of `pdf` (a Buffer) at `dpi` and return per-page measurements:
 *   widthPt/heightPt   page size in points
 *   ink                fraction of pixels that are not paper-white
 *   colour             fraction of clearly coloured (saturated) pixels
 *   blackRun           longest horizontal run of pure-black pixels, in mm
 *   darkRuns           lengths (mm) of long horizontal runs of dark pixels (outlines, strip edges)
 *   text               the page's text
 */
export async function measurePdf(browser, pdf, dpi = 150) {
  const page = await browser.newPage();
  try {
    await page.route(ORIGIN + "/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (files[path])
        return route.fulfill({
          body: await readFile(resolve(files[path])),
          contentType: "text/javascript",
        });
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><script type="module">
          // Run pdf.js on the page's own thread (no separate worker to fetch).
          window.pdfjsWorker = await import("./pdf.worker.mjs");
          const pdfjs = await import("./pdf.mjs");
          window.pdfjs = pdfjs;
        </script>`,
      });
    });
    await page.goto(ORIGIN + "/index.html");
    await page.waitForFunction(() => !!window.pdfjs);
    return await page.evaluate(
      async ({ b64, dpi }) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const doc = await window.pdfjs.getDocument({ data: bytes }).promise;
        const pxToMm = 25.4 / dpi,
          out = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const pg = await doc.getPage(n),
            unit = pg.getViewport({ scale: 1 }),
            vp = pg.getViewport({ scale: dpi / 72 });
          const c = document.createElement("canvas");
          c.width = Math.round(vp.width);
          c.height = Math.round(vp.height);
          const g = c.getContext("2d", { willReadFrequently: true });
          g.fillStyle = "#fff";
          g.fillRect(0, 0, c.width, c.height);
          await pg.render({ canvasContext: g, canvas: c, viewport: vp }).promise;
          const d = g.getImageData(0, 0, c.width, c.height).data;
          let ink = 0,
            colour = 0,
            blackRun = 0;
          const dark = new Map();
          for (let y = 0; y < c.height; y++) {
            let b = 0,
              k = 0;
            for (let x = 0; x <= c.width; x++) {
              const i = (y * c.width + x) * 4;
              const r = d[i],
                gg = d[i + 1],
                bb = d[i + 2],
                inside = x < c.width;
              const hi = Math.max(r, gg, bb),
                lo = Math.min(r, gg, bb);
              if (inside && lo < 245) ink++;
              if (inside && hi - lo > 40) colour++;
              if (inside && hi < 40) b++;
              else {
                if (b > blackRun) blackRun = b;
                b = 0;
              }
              if (inside && r * 0.3 + gg * 0.59 + bb * 0.11 < 130) k++;
              else {
                if (k >= 80) {
                  const mm = Math.round(k * pxToMm * 10) / 10;
                  dark.set(mm, (dark.get(mm) || 0) + 1);
                }
                k = 0;
              }
            }
          }
          const total = c.width * c.height;
          const text = (await pg.getTextContent()).items.map((i) => i.str).join(" ");
          out.push({
            widthPt: unit.width,
            heightPt: unit.height,
            ink: ink / total,
            colour: colour / total,
            blackRun: blackRun * pxToMm,
            darkRuns: [...dark.keys()].sort((a, b) => a - b),
            text,
          });
        }
        return out;
      },
      { b64: pdf.toString("base64"), dpi },
    );
  } finally {
    await page.close();
  }
}
