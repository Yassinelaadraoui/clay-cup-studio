import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createSurface, VESSEL_KINDS } from "../../src/vessel.mjs";
import { pinPoint } from "../../src/geometry.mjs";

const designs = VESSEL_KINDS.map((kind) => ({ kind, vessel: kind, diameter: 84, height: 94 }));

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
