import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeDesign,
  fromDesignFile,
  toDesignFile,
  cloneDesign,
  sameDesign,
  LIMITS,
} from "../../src/draft.mjs";

const tri = [
  [0, 0],
  [10, 0],
  [0, 10],
];
const png = "data:image/png;base64,iVBORw0KGgo=";

test("empty or junk input becomes a safe blank design", () => {
  for (const raw of [null, undefined, 42, "x", [], { layers: "nope" }]) {
    const d = normalizeDesign(raw);
    assert.equal(d.name, "Untitled mug");
    assert.equal(d.diameter, 84);
    assert.deepEqual(d.layers, []);
    assert.equal(d.decal, undefined);
  }
});

test("version 1 drafts keep their fields", () => {
  const v1 = {
    name: "Old mug",
    diameter: 90,
    height: 100,
    glaze: "#33476F",
    decal: {
      src: png,
      width: 70,
      height: 88,
      x: -10,
      y: 0,
      wrap: true,
      handleStyle: "art",
      matchGlaze: false,
    },
    layers: [
      {
        name: "Bolt",
        color: "#ffce61",
        depth: 3,
        points: tri,
        x: 1,
        y: 2,
        base: 0,
        scale: 91,
        surface: "handle",
        handleT: 0.4,
        handleAngle: 0.2,
      },
      {
        name: "Star",
        color: "#fff3ae",
        depth: 1.5,
        points: tri,
        x: 3,
        y: 4,
        scale: 100,
        mount: "point",
        pin: "top",
        lean: 60,
        turn: 30,
      },
    ],
  };
  const d = normalizeDesign(v1);
  assert.equal(d.glaze, "#33476f");
  assert.equal(d.decal.handleStyle, "art");
  assert.equal(d.decal.matchGlaze, false);
  assert.equal(d.layers[0].surface, "handle");
  assert.equal(d.layers[0].handleT, 0.4);
  assert.equal(d.layers[1].pin, "top");
  assert.equal(d.layers[1].lean, 60);
});

test("out-of-range and broken values are clamped or dropped", () => {
  const d = normalizeDesign({
    diameter: 9999,
    height: "70",
    glaze: "red",
    decal: { src: "javascript:alert(1)", width: 10, height: 10 },
    layers: [
      { points: [[1, 2]] },
      { points: tri, depth: 50, scale: 1, color: "blue", pin: "elsewhere", mount: "point" },
      "junk",
    ],
  });
  assert.equal(d.diameter, LIMITS.diameter[1]);
  assert.equal(d.height, 70);
  assert.equal(d.glaze, "#e7c2ba");
  assert.equal(d.decal, undefined);
  assert.equal(d.layers.length, 1);
  assert.equal(d.layers[0].depth, LIMITS.depth[1]);
  assert.equal(d.layers[0].scale, LIMITS.scale[0]);
  assert.equal(d.layers[0].pin, "center");
});

test("design files round-trip and reject other JSON", () => {
  const d = normalizeDesign({ name: "File mug", layers: [{ points: tri }] });
  assert.deepEqual(fromDesignFile(toDesignFile(d, "test")), d);
  assert.deepEqual(fromDesignFile(JSON.stringify(d)).name, "File mug");
  assert.throws(() => fromDesignFile("{"), /not a Clay Cup Studio design/);
  assert.throws(() => fromDesignFile('{"hello":1}'), /not a Clay Cup Studio design/);
  assert.throws(
    () => fromDesignFile('{"format":"clay-cup-studio","version":99,"design":{}}'),
    /newer version/,
  );
});

test("cloneDesign is deep but shares the artwork string; sameDesign compares content", () => {
  const d = normalizeDesign({ decal: { src: png, width: 1, height: 1 }, layers: [{ points: tri }] });
  const c = cloneDesign(d);
  c.layers[0].points[0][0] = 99;
  assert.equal(d.layers[0].points[0][0], 0);
  assert.equal(c.decal.src, d.decal.src);
  assert.ok(sameDesign(d, cloneDesign(d)));
  assert.ok(!sameDesign(d, c));
});

test("print guide settings are kept, cleaned and copied", () => {
  assert.equal(normalizeDesign({}).guide, undefined);
  const d = normalizeDesign({ guide: { paper: "letter", notes: "Underglaze: navy\nSlip: white" } });
  assert.deepEqual(d.guide, { paper: "letter", notes: "Underglaze: navy\nSlip: white" });
  assert.deepEqual(normalizeDesign({ guide: { paper: "A3", notes: 7 } }).guide, { paper: "a4", notes: "" });
  assert.equal(normalizeDesign({ guide: { notes: "x".repeat(5000) } }).guide.notes.length, LIMITS.notes);
  const copy = cloneDesign(d);
  copy.guide.notes = "changed";
  assert.equal(d.guide.notes, "Underglaze: navy\nSlip: white");
  assert.equal(sameDesign(d, cloneDesign(d)), true);
  assert.deepEqual(fromDesignFile(toDesignFile(d)).guide, d.guide);
});
