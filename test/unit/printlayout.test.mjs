import { test } from "node:test";
import assert from "node:assert/strict";
import {
  developBand,
  splitBand,
  sectorPoint,
  stripLimit,
  stripOutline,
  cutoutBox,
  isPale,
  usableArea,
} from "../../src/printlayout.mjs";
import { createSurface } from "../../src/vessel.mjs";

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} should be ${b} ±${tol}`);

/** A test surface with a given radius function over a band from +40 to -40 mm. */
function fake(radiusAt, extra = {}) {
  return {
    printBand: { top: 40, bottom: -40 },
    radiusAt,
    refRadius: radiusAt(0),
    circumference: 2 * Math.PI * radiusAt(0),
    developable: true,
    ...extra,
  };
}

test("a straight mug unrolls to an exact rectangle the size of the band", () => {
  const s = createSurface({ diameter: 84, height: 94 });
  const dev = developBand(s);
  assert.equal(dev.kind, "rect");
  assert.equal(dev.exact, true);
  near(dev.width, Math.PI * 84, 1e-9);
  near(dev.height, s.printBand.top - s.printBand.bottom);
});

test("rectangle strips cover the whole band and each fits on A4 and Letter", () => {
  const dev = developBand(createSurface({ diameter: 130, height: 145 }));
  for (const paper of ["a4", "letter"]) {
    const strips = splitBand(dev, paper),
      limit = stripLimit(paper);
    assert.ok(strips.length >= 2, "a 408 mm wrap needs several strips");
    near(
      strips.reduce((s, x) => s + x.width, 0),
      dev.width,
      1e-9,
    );
    for (const s of strips) {
      assert.ok(s.width <= limit.width + 1e-9 && s.height <= limit.height);
      assert.equal(s.count, strips.length);
    }
    assert.equal(strips[0].u0, 0);
    assert.equal(strips.at(-1).u1, 1);
  }
});

test("a narrow wrap fits on one strip; Letter usable area is wider than A4", () => {
  const dev = developBand(fake(() => 24));
  assert.equal(splitBand(dev, "a4").length, 1);
  assert.ok(usableArea("letter").width > usableArea("a4").width);
  assert.ok(usableArea("letter").height < usableArea("a4").height);
});

test("a straight taper unrolls to an exact annular sector with the right arc lengths", () => {
  // Radius 45 at the top, 35 at the bottom over 80 mm of height.
  const s = fake((y) => 40 + y / 8);
  const dev = developBand(s);
  assert.equal(dev.kind, "sector");
  assert.equal(dev.exact, true);
  near(dev.slant, Math.hypot(10, 80));
  // Arc length on paper equals the real circumference at that height.
  near(dev.angle * dev.rhoTop, 2 * Math.PI * 45, 1e-9);
  near(dev.angle * dev.rhoBottom, 2 * Math.PI * 35, 1e-9);
  near(dev.rhoTop - dev.rhoBottom, dev.slant, 1e-9);
  for (const paper of ["a4", "letter"]) {
    const strips = splitBand(dev, paper),
      limit = stripLimit(paper);
    near(
      strips.reduce((t, x) => t + x.topArc, 0),
      2 * Math.PI * 45,
      1e-9,
    );
    for (const st of strips) {
      assert.ok(st.width <= limit.width + 1e-9, "sector strip too wide");
      assert.ok(st.height <= limit.height + 1e-9, "sector strip too tall");
      // Every outline point sits inside the strip's own box.
      for (const [x, y] of stripOutline(st)) {
        assert.ok(x >= -1e-6 && x <= st.width + 1e-6, "x outside box " + x);
        assert.ok(y >= -1e-6 && y <= st.height + 1e-6, "y outside box " + y);
      }
      // The paper distance between top and bottom edge along the centre line is the slant height.
      const a = sectorPoint(st, 0.5, 0),
        b = sectorPoint(st, 0.5, 1);
      near(Math.hypot(a[0] - b[0], a[1] - b[1]), dev.slant, 1e-6);
    }
  }
});

test("a taper that widens towards the foot also develops exactly, upright on the page", () => {
  const dev = developBand(fake((y) => 40 - y / 8));
  assert.equal(dev.kind, "sector");
  const [st] = splitBand(dev, "a4");
  const top = sectorPoint(st, 0.5, 0),
    bottom = sectorPoint(st, 0.5, 1);
  assert.ok(top[1] < bottom[1], "top of the band prints above the bottom");
  for (const [x, y] of stripOutline(st)) assert.ok(x >= -1e-6 && y >= -1e-6 && y <= st.height + 1e-6);
});

test("a rounded belly is never called exact", () => {
  const dev = developBand(fake((y) => 40 + 6 * Math.cos((y / 40) * (Math.PI / 2))));
  assert.equal(dev.kind, "approx");
  assert.equal(dev.exact, false);
  assert.equal(splitBand(dev, "a4")[0].shape, "rect");
});

test("a vessel that says its unroll is not exact is labelled approximate", () => {
  const s = fake(() => 40, { unroll: () => ({ exact: false, bands: [{}, {}] }) });
  assert.equal(developBand(s).exact, false);
  const t = fake(() => 40, { developable: false });
  assert.equal(developBand(t).kind, "approx");
});

test("clay cutout boxes are measured at the piece scale", () => {
  const box = cutoutBox(
    [
      [-5, -10],
      [5, -10],
      [5, 10],
    ],
    150,
  );
  near(box.size.width, 15);
  near(box.size.height, 30);
  near(box.width, 17);
});

test("pale strips are detected so they get a visible outline", () => {
  const white = new Uint8ClampedArray(400).fill(250),
    clear = new Uint8ClampedArray(400).fill(0);
  const art = new Uint8ClampedArray(400).fill(250);
  for (let i = 0; i < 400; i += 8) art[i] = art[i + 1] = 20;
  assert.equal(isPale(white), true);
  assert.equal(isPale(clear), true);
  assert.equal(isPale(art), false);
});
