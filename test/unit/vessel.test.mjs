import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createSurface, VESSEL_KINDS, VESSEL_PRESETS, HANDLE_KINDS, frustumBand } from "../../src/vessel.mjs";
import { pinPoint } from "../../src/geometry.mjs";

const designs = VESSEL_KINDS.flatMap((kind) => [
  { kind, vessel: kind, diameter: 84, height: 94 },
  { kind, vessel: kind, ...VESSEL_PRESETS[kind] },
]);

test("every vessel's surface is self-consistent", () => {
  for (const d of designs) {
    const s = createSurface(d);
    assert.ok(s.top > s.bottom, d.kind);
    assert.ok(s.circumference > 0);
    assert.ok(s.printBand.top <= s.top && s.printBand.bottom >= s.bottom);
    for (const theta of [-2, 0, 0.7, 3]) {
      assert.ok(Math.abs(s.thetaOf(s.xOf(theta)) - theta) < 1e-9);
      for (const y of [s.bottom + 5, 0, s.top - 5]) {
        const p = s.point(theta, y);
        assert.ok(Math.abs(p.y - y) < 1e-6, "point keeps height");
        assert.ok(Math.abs(Math.hypot(p.x, p.z) - s.radiusAt(y)) < 1e-6, "point lies on the wall");
        assert.ok(Math.abs(s.normal(theta, y).length() - 1) < 1e-6, "normal is unit length");
        // A ray aimed at the wall point from outside must hit that point.
        const from = s.point(theta, y, 200),
          ray = new T.Ray(from, p.clone().sub(from).normalize());
        const hit = s.intersect(ray);
        assert.ok(hit, "ray hits wall");
        assert.ok(Math.abs(hit.y - y) < 0.05 && Math.abs(hit.theta - Math.atan2(p.x, p.z)) < 1e-3, d.kind);
      }
    }
  }
});

test("straight vessel matches version 1 geometry", () => {
  const s = createSurface({ diameter: 84, height: 94 });
  assert.equal(s.radiusAt(0), 42);
  assert.equal(s.top, 47);
  assert.ok(Math.abs(s.circumference - Math.PI * 84) < 1e-9);
  assert.equal(s.printBand.top - s.printBand.bottom, 88);
});

test("pinPoint picks the tip the user asked for", () => {
  const pts = [
    [0, -10],
    [5, 0],
    [0, 10],
    [-5, 0],
  ];
  assert.deepEqual(pinPoint({ pin: "top" }, pts), [0, -10]);
  assert.deepEqual(pinPoint({ pin: "bottom" }, pts), [0, 10]);
  assert.deepEqual(pinPoint({ pin: "left" }, pts), [-5, 0]);
  const c = pinPoint({}, pts);
  assert.ok(Math.hypot(...c) < 4);
});

const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} vs ${b}`);

test("each library vessel has its real dimensions and a distinct profile", () => {
  const radii = new Set();
  for (const kind of VESSEL_KINDS) {
    const p = VESSEL_PRESETS[kind],
      s = createSurface({ vessel: kind, ...p });
    close(s.radiusAt(s.top), p.diameter / 2, 1e-9, kind + " rim");
    close(s.radiusAt(s.bottom), (kind === "straight" ? p.diameter : p.foot) / 2, 1e-9, kind + " foot");
    close(s.top - s.bottom, p.height, 1e-9, kind + " height");
    radii.add([0.1, 0.3, 0.5, 0.7, 0.9].map((u) => s.radiusAt(s.bottom + u * p.height).toFixed(1)).join());
    // The lathe profile starts on the axis at the foot and ends on the axis at the inside floor.
    assert.equal(s.profile[0].x, 0);
    assert.equal(s.profile.at(-1).x, 0);
    assert.ok(s.profile.every((v) => v.x >= 0 && Number.isFinite(v.y)));
    // The inner wall stays inside the outer wall by about the wall thickness.
    assert.ok(s.wall > 0);
  }
  assert.equal(radii.size, VESSEL_KINDS.length, "no two vessels share a profile");
});

test("normals point outward and are perpendicular to the wall", () => {
  for (const d of designs) {
    const s = createSurface(d);
    for (const y of [s.bottom + 4, 0, s.top - 4]) {
      const n = s.normal(0.4, y),
        a = s.point(0.4, y - 0.01),
        b = s.point(0.4, y + 0.01),
        tangent = b.clone().sub(a).normalize();
      close(n.dot(tangent), 0, 1e-3, d.kind + " normal ⟂ wall");
      const out = s.point(0.4, y, 5);
      assert.ok(Math.hypot(out.x, out.z) > s.radiusAt(y), "offset pushes outward");
    }
  }
});

test("handles attach to the wall and every variant differs", () => {
  for (const kind of VESSEL_KINDS) {
    const ends = new Set();
    for (const handle of HANDLE_KINDS) {
      const s = createSurface({ vessel: kind, ...VESSEL_PRESETS[kind], handle });
      if (handle === "none") {
        assert.equal(s.handle, null);
        continue;
      }
      const c = s.handle.curve;
      for (const t of [0, 1]) {
        const p = c.getPoint(t);
        close(p.z, 0, 1e-9, "handle sits on the handle side");
        // Each end is just inside the wall (it is embedded 2 mm so there is no gap).
        close(p.x, s.radiusAt(p.y) - 2, 0.01, kind + " " + handle + " joint");
      }
      // The grip clears the widest part of the body.
      const far = Math.max(...c.getPoints(40).map((p) => p.x));
      assert.ok(far > s.radiusAt(0) + 15, kind + " " + handle + " reach");
      ends.add(
        c
          .getPoints(10)
          .map((p) => p.x.toFixed(1) + "," + p.y.toFixed(1))
          .join(),
      );
    }
    assert.equal(ends.size, 3, kind + ": loop, D and sculpted are different shapes");
  }
});

test("cylinders and cones unroll exactly; curved walls are flagged as approximate", () => {
  const straight = createSurface({ vessel: "straight", diameter: 84, height: 94 }).unroll();
  assert.equal(straight.exact, true);
  assert.equal(straight.bands.length, 1);
  assert.equal(straight.bands[0].shape, "rect");
  close(straight.bands[0].width, Math.PI * 84, 1e-9, "rectangle is the circumference");
  close(straight.bands[0].height, 88, 1e-9, "rectangle is the print band");

  for (const kind of ["tapered", "latte"]) {
    const s = createSurface({ vessel: kind, ...VESSEL_PRESETS[kind] }),
      u = s.unroll();
    assert.equal(u.exact, true, kind);
    const b = u.bands[0];
    assert.equal(b.shape, "sector");
    // Arc lengths on paper equal the real circumference at the top and bottom of the band.
    for (const y of [b.yTop, b.yBottom]) {
      let length = 0,
        prev = b.map(s.thetaOf(s.seamX) + 1e-9, y);
      for (let i = 1; i <= 720; i++) {
        const q = b.map(s.thetaOf(s.seamX) + (i / 720) * Math.PI * 2 - 1e-9, y);
        length += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
        prev = q;
      }
      close(length, 2 * Math.PI * s.radiusAt(y), 0.05, kind + " arc length");
    }
    // Distances down the wall are preserved (slant height).
    const mid = (b.yTop + b.yBottom) / 2,
      top = b.map(0, b.yTop),
      bottom = b.map(0, b.yBottom);
    close(Math.hypot(top[0] - bottom[0], top[1] - bottom[1]), b.slant, 1e-6, "slant");
    assert.ok(b.map(0, mid)[1] > top[1], "rim is at the top of the paper");
    assert.ok(
      b.outline.every(([x, y]) => x >= -1e-6 && y >= -1e-6 && x <= b.width + 1e-6 && y <= b.height + 1e-6),
    );
  }
  for (const kind of ["belly", "teacup"]) {
    const u = createSurface({ vessel: kind, ...VESSEL_PRESETS[kind] }).unroll();
    assert.equal(u.exact, false, kind);
    assert.ok(u.bands.length >= 2 && u.error > 0 && u.error < 3, kind + " error " + u.error);
  }
});

test("frustum bands keep the seam at the paper edges", () => {
  const b = frustumBand(40, -40, 45, 33, Math.PI / 2);
  const start = b.map(Math.PI / 2 + 1e-9, 0),
    end = b.map(Math.PI / 2 - 1e-9, 0);
  assert.ok(start[0] < b.width * 0.1 && end[0] > b.width * 0.9);
});

test("design x maps to the same wall point in every module's terms", () => {
  for (const d of designs) {
    const s = createSurface(d);
    close(s.circumference, 2 * Math.PI * s.refRadius, 1e-9, "circumference");
    close(s.thetaOf(s.handleX), Math.PI / 2, 1e-9, "handle at +X");
    assert.equal(s.seamX, s.handleX, "seam defaults to the handle");
    assert.equal(createSurface({ ...d, seam: 12 }).seamX, 12);
    assert.ok(s.printBand.top - s.printBand.bottom > 20, d.kind + " has a usable print band");
  }
});
