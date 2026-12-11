import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createSurface } from "../../src/vessel.mjs";
import { buildPiece } from "../../src/pieces.mjs";
import { clampToOutline, insideOutline, pinPoint, placementIssues } from "../../src/geometry.mjs";
import { normalizeDesign, normalizeLayer, cloneDesign } from "../../src/draft.mjs";
import { mirrorOutline, rotateOutline, outlineSize } from "../../src/tray.mjs";

const square = [
  [-6, -6],
  [6, -6],
  [6, 6],
  [-6, 6],
];
const bolt = [
  [-5, -13],
  [8, -13],
  [2, -3],
  [9, -3],
  [-5, 14],
  [-1, 2],
  [-8, 2],
];
const surface = createSurface({ diameter: 84, height: 94 });
const layer = (extra) =>
  normalizeLayer({ name: "t", color: "#cc8866", depth: 3, points: bolt, x: 0, y: 0, scale: 100, ...extra });
const codes = (p) => placementIssues(p, buildPiece(p, 0, surface), surface).map((i) => i.code);

test("a picked contact point is kept on the clay", () => {
  assert.equal(insideOutline(square, [0, 0]), true);
  assert.equal(insideOutline(square, [9, 0]), false);
  const q = clampToOutline(square, [20, 0]);
  assert.ok(insideOutline(square, q) && q[0] > 5 && q[0] <= 6);
  assert.deepEqual(pinPoint({ pin: "picked", pinAt: [2, 3], scale: 100 }, square), [2, 3]);
  // Scaled with the piece.
  assert.deepEqual(
    pinPoint(
      { pin: "picked", pinAt: [2, 3], scale: 150 },
      square.map(([x, y]) => [x * 1.5, y * 1.5]),
    ),
    [3, 4.5],
  );
});

test("picked contacts survive saving; a picked contact without a position falls back to the middle", () => {
  assert.deepEqual(layer({ mount: "point", pin: "picked", pinAt: [1, 2] }).pinAt, [1, 2]);
  const broken = layer({ mount: "point", pin: "picked" });
  assert.equal(broken.pin, "center");
  assert.equal(broken.pinAt, undefined);
  const d = normalizeDesign({ layers: [{ ...layer({ mount: "point", pin: "picked", pinAt: [1, 2] }) }] });
  const copy = cloneDesign(d);
  copy.layers[0].pinAt[0] = 9;
  assert.equal(d.layers[0].pinAt[0], 1, "clones do not share the contact point");
});

test("the joint collar touches both the wall and the piece at every tilt", () => {
  for (const pin of ["top", "bottom", "center", "picked"])
    for (const lean of [5, 45, 75]) {
      const p = layer({ mount: "point", pin, pinAt: [-6, 1], lean, turn: 30 });
      const [clay, join] = buildPiece(p, 0, surface);
      assert.equal(join.userData.role, "join");
      join.geometry.computeBoundingBox();
      const box = join.geometry.boundingBox,
        centre = box.getCenter(new T.Vector3());
      // Reaches into the wall...
      const minRadial = Math.min(
        ...Array.from({ length: join.geometry.attributes.position.count }, (_, i) =>
          Math.hypot(join.geometry.attributes.position.getX(i), join.geometry.attributes.position.getZ(i)),
        ),
      );
      assert.ok(minRadial < surface.radiusAt(centre.y), `collar reaches the wall (${pin}, ${lean}°)`);
      // ...and overlaps the clay piece.
      const a = clay.geometry.attributes.position,
        v = new T.Vector3();
      let touches = false;
      for (let i = 0; i < a.count && !touches; i++) touches = box.containsPoint(v.fromBufferAttribute(a, i));
      assert.ok(touches, `collar overlaps the piece (${pin}, ${lean}°)`);
      assert.ok(!placementIssues(p, [clay, join], surface).some((i) => i.code === "clipping"));
    }
});

test("placement checks flag floating, clipping and handle-grip pieces", () => {
  assert.deepEqual(codes(layer({})), [], "a flush piece on the front is fine");
  assert.ok(codes(layer({ y: -50 })).includes("floating"), "a piece hanging over the rim floats");
  assert.ok(codes(layer({ mount: "point", y: 60 })).includes("floating"), "contact below the foot floats");
  // On the wall right where the handle joins: runs into the handle.
  const theta = Math.PI / 2;
  assert.ok(codes(layer({ x: surface.xOf(theta), y: -surface.top * 0.54 })).includes("clipping"));
  // A big piece on the inside of the handle fills the finger gap.
  const inner = layer({ surface: "handle", handleT: 0.5, handleAngle: -Math.PI / 2, scale: 120, depth: 4 });
  const all = codes(inner);
  assert.ok(all.includes("grip"), all.join());
  // The same piece on the outside of the handle is fine.
  assert.ok(!codes({ ...inner, handleAngle: Math.PI / 2 }).includes("grip"));
  // No handle on the vessel.
  const noHandle = { ...surface, handle: null };
  assert.deepEqual(
    placementIssues(layer({ surface: "handle" }), [], noHandle).map((i) => i.code),
    ["no-handle"],
  );
});

test("the clay tray is saved with the design and cleaned on load", () => {
  const d = normalizeDesign({
    tray: [
      { id: "a", name: "Horn", color: "#AA5500", depth: 3, points: square.map(([x, y]) => [x + 40, y + 30]) },
      { id: "a", name: "Copy", points: square.map(([x, y]) => [x + 200, y + 30]) },
      { name: "broken", points: [[1, 2]] },
    ],
  });
  assert.equal(d.tray.length, 2);
  assert.notEqual(d.tray[0].id, d.tray[1].id);
  assert.equal(d.tray[0].color, "#aa5500");
  assert.ok(
    d.tray[1].points.every(([x]) => x <= 96),
    "points stay on the workbench",
  );
  const copy = cloneDesign(d);
  copy.tray[0].points[0][0] = 0;
  assert.notEqual(d.tray[0].points[0][0], 0);
  assert.equal(normalizeDesign({}).tray, undefined, "no tray key until it is used");
});

test("tray outline tools mirror and rotate around the middle and keep the size", () => {
  const pts = bolt.map(([x, y]) => [x + 48, y + 31]);
  const m = mirrorOutline(pts);
  assert.deepEqual(outlineSize(m), outlineSize(pts));
  assert.deepEqual(
    mirrorOutline(m).map((q) => q.map((n) => +n.toFixed(6))),
    pts,
  );
  const r = rotateOutline(rotateOutline(pts, 90), -90);
  r.forEach((q, i) => assert.ok(Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]) < 1e-6));
  const s = outlineSize(rotateOutline(pts, 90));
  assert.ok(Math.abs(s.width - outlineSize(pts).height) < 1e-6);
});

test("the old single workbench draft converts to a tray piece at the same size", async () => {
  const { fromLegacyBench } = await import("../../src/tray.mjs");
  const t = fromLegacyBench({
    points: [
      [100, 100],
      [200, 100],
      [150, 200],
    ],
    color: "#123456",
    thickness: "5",
    name: "Horn",
  });
  assert.equal(t.name, "Horn");
  assert.equal(t.depth, 5);
  assert.deepEqual(t.points, [
    [20, 20],
    [40, 20],
    [30, 40],
  ]);
  assert.equal(fromLegacyBench({ points: "x" }), null);
  assert.equal(fromLegacyBench(null), null);
});
