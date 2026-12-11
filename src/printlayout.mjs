// Paper layout maths for the worktable guide. Pure: no DOM, no Three.js rendering.
// All lengths are millimetres.
//
// developBand(surface) answers "what flat shape covers the printed band of this vessel?":
//   rect    a straight wall unrolls to an exact rectangle
//   sector  a straight-sided taper (cone) unrolls to an exact annular sector
//   approx  curved walls (belly, teacup) cannot be flattened exactly: the guide labels those
//           strips as a placement reference, never as actual size.
// splitBand() then cuts the developed band into strips that fit the chosen paper.

export const PAPER = Object.freeze({
  a4: Object.freeze({ id: "a4", label: "A4", css: "A4", width: 210, height: 297 }),
  letter: Object.freeze({ id: "letter", label: "US Letter", css: "letter", width: 215.9, height: 279.4 }),
});
export const PAGE_MARGIN = 12;
/** Room kept round every strip for trim marks and edge labels. */
export const MARK_SPACE = 9;
/** Room kept above every strip for its heading. */
export const HEADING_SPACE = 22;

export const paperFor = (id) => PAPER[id] || PAPER.a4;

/** Printable area of a page (inside the @page margins). */
export function usableArea(paperId) {
  const p = paperFor(paperId);
  return { width: p.width - 2 * PAGE_MARGIN, height: p.height - 2 * PAGE_MARGIN };
}

/** Largest strip (artwork only, without marks) that fits on one page. */
export function stripLimit(paperId) {
  const u = usableArea(paperId);
  return { width: u.width - 2 * MARK_SPACE, height: u.height - 2 * MARK_SPACE - HEADING_SPACE };
}

const close = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;

/**
 * Describe the flat development of the printed band.
 * Uses surface.unroll() when the vessel provides it; otherwise derives it from radiusAt().
 * @returns {{kind:"rect"|"sector"|"approx", exact:boolean, width:number, height:number,
 *   rTop:number, rBottom:number, slant:number, rhoTop?:number, rhoBottom?:number, angle?:number,
 *   bands?:object[]}}
 */
export function developBand(surface) {
  const top = surface.printBand.top,
    bottom = surface.printBand.bottom,
    rTop = surface.radiusAt(top),
    rBottom = surface.radiusAt(bottom),
    height = Math.max(0, top - bottom);
  let exact = surface.developable !== false;
  let bands = null;
  if (typeof surface.unroll === "function") {
    const u = surface.unroll();
    bands = Array.isArray(u?.bands) ? u.bands : null;
    if (u && typeof u.exact === "boolean") exact = u.exact;
    if (bands && bands.length > 1) exact = false;
  }
  // Check that the wall really is straight between top and bottom (cylinder or cone).
  const samples = 8;
  let straight = true;
  for (let i = 1; i < samples; i++) {
    const t = i / samples,
      y = top + (bottom - top) * t,
      expect = rTop + (rBottom - rTop) * t;
    if (!close(surface.radiusAt(y), expect, 0.15)) straight = false;
  }
  const width = surface.circumference ?? 2 * Math.PI * (surface.refRadius ?? rTop);
  const base = { width, height, rTop, rBottom, slant: Math.hypot(rTop - rBottom, height), bands };
  if (!straight || !exact) return { ...base, kind: "approx", exact: false };
  if (close(rTop, rBottom, 0.05)) return { ...base, kind: "rect", exact: true, width: 2 * Math.PI * rTop };
  // Cone: unrolls to an annular sector. rho = distance from the cone apex along the wall.
  const dr = Math.abs(rTop - rBottom),
    slant = base.slant,
    rhoTop = (rTop * slant) / dr,
    rhoBottom = (rBottom * slant) / dr,
    angle = (2 * Math.PI * dr) / slant;
  return { ...base, kind: "sector", exact: true, rhoTop, rhoBottom, angle };
}

/** Bounding box of an annular sector piece of angle `a`, inner radius `ri`, outer radius `ro`. */
export function sectorBox(a, ri, ro) {
  const half = a / 2;
  const width = half >= Math.PI / 2 ? 2 * ro : 2 * ro * Math.sin(half);
  const height = ro - ri * Math.cos(Math.min(half, Math.PI));
  return { width, height: Math.max(height, ro - ri) };
}

/**
 * Cut the developed band into strips that each fit on one page.
 * Every strip covers wrap texture columns [u0, u1) (0..1, left edge = seam).
 * rect/approx strips are width x height rectangles; sector strips are pieces of the annulus.
 */
export function splitBand(dev, paperId, maxStrips = 24) {
  const limit = stripLimit(paperId);
  const strips = [];
  if (dev.kind === "sector") {
    const ri = Math.min(dev.rhoTop, dev.rhoBottom),
      ro = Math.max(dev.rhoTop, dev.rhoBottom);
    let n = 1;
    while (n < maxStrips) {
      const box = sectorBox(dev.angle / n, ri, ro);
      if (box.width <= limit.width && box.height <= limit.height) break;
      n++;
    }
    const box = sectorBox(dev.angle / n, ri, ro);
    for (let i = 0; i < n; i++)
      strips.push({
        index: i,
        count: n,
        u0: i / n,
        u1: (i + 1) / n,
        shape: "sector",
        angle: dev.angle / n,
        rhoTop: dev.rhoTop,
        rhoBottom: dev.rhoBottom,
        width: box.width,
        height: box.height,
        topArc: (dev.angle / n) * dev.rhoTop,
        bottomArc: (dev.angle / n) * dev.rhoBottom,
      });
    return strips;
  }
  const n = Math.max(1, Math.min(maxStrips, Math.ceil(dev.width / limit.width - 1e-9)));
  for (let i = 0; i < n; i++)
    strips.push({
      index: i,
      count: n,
      u0: i / n,
      u1: (i + 1) / n,
      shape: "rect",
      width: dev.width / n,
      height: dev.height,
    });
  return strips;
}

/**
 * Where a point of a sector strip lies on the paper (strip-local mm, y down, origin top-left of
 * the strip's bounding box). u, v in 0..1 across the strip and from the top of the band.
 */
export function sectorPoint(strip, u, v) {
  const a = strip.angle * (u - 0.5),
    rho = strip.rhoTop + (strip.rhoBottom - strip.rhoTop) * v,
    ro = Math.max(strip.rhoTop, strip.rhoBottom),
    ri = Math.min(strip.rhoTop, strip.rhoBottom),
    cx = strip.width / 2;
  if (strip.rhoTop >= strip.rhoBottom) return [cx + rho * Math.sin(a), ro - rho * Math.cos(a)];
  // Wider at the bottom: the apex sits above the strip.
  const apexY = -ri * Math.cos(strip.angle / 2);
  return [cx + rho * Math.sin(a), apexY + rho * Math.cos(a)];
}

/** Outline of a strip as a closed polygon in strip-local mm (for the trim line). */
export function stripOutline(strip, steps = 48) {
  if (strip.shape !== "sector")
    return [
      [0, 0],
      [strip.width, 0],
      [strip.width, strip.height],
      [0, strip.height],
    ];
  const out = [];
  for (let i = 0; i <= steps; i++) out.push(sectorPoint(strip, i / steps, 0));
  for (let i = steps; i >= 0; i--) out.push(sectorPoint(strip, i / steps, 1));
  return out;
}

/** Bounding box (mm) of a clay outline at its saved scale, with a little room for the cut line. */
export function cutoutBox(points, scale = 100, pad = 1) {
  const pts = points.map(([x, y]) => [(x * scale) / 100, (y * scale) / 100]);
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const left = Math.min(...xs),
    top = Math.min(...ys),
    width = Math.max(...xs) - left,
    height = Math.max(...ys) - top;
  return {
    pts,
    left: left - pad,
    top: top - pad,
    width: width + 2 * pad,
    height: height + 2 * pad,
    size: { width, height },
  };
}

/** Is a print band canvas almost entirely one pale colour? Then it needs a clear outline and label. */
export function isPale(rgbaPixels, threshold = 232) {
  let pale = 0,
    total = 0;
  for (let i = 0; i < rgbaPixels.length; i += 4) {
    total++;
    const a = rgbaPixels[i + 3];
    if (a < 20 || Math.min(rgbaPixels[i], rgbaPixels[i + 1], rgbaPixels[i + 2]) >= threshold) pale++;
  }
  return total > 0 && pale / total > 0.97;
}
