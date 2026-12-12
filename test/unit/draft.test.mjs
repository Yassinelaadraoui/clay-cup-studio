import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeDesign,
  fromDesignFile,
  toDesignFile,
  cloneDesign,
  sameDesign,
  LIMITS,
  VESSEL_KINDS,
  VESSEL_PRESETS,
  HANDLE_KINDS,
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
    assert.deepEqual(d.art, []);
    assert.equal(d.vessel, "straight");
    assert.equal(d.handle, "loop");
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
  // The single version 1 decal becomes the first artwork layer.
  assert.equal(d.decal, undefined);
  assert.equal(d.art.length, 1);
  assert.equal(d.art[0].src, png);
  assert.equal(d.art[0].fill, "wrap");
  assert.equal(d.art[0].width, 70);
  assert.equal(d.art[0].x, -10);
  assert.ok(Math.abs(d.art[0].iw / d.art[0].ih - 70 / 88) < 1e-9, "aspect kept");
  assert.equal(d.handleStyle, "art");
  assert.equal(d.matchGlaze, false);
  assert.equal(d.vessel, "straight");
  assert.equal(d.foot, 90);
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
  assert.deepEqual(d.art, []);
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
  assert.equal(c.art[0].src, d.art[0].src);
  c.art[0].crop.x = 0.5;
  assert.equal(d.art[0].crop.x, 0, "crop is copied, not shared");
  const e = cloneDesign(d);
  e.art[0].src = "data:image/png;base64,AAAA";
  assert.ok(!sameDesign(d, e), "a different picture is a change");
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

test("vessel fields: presets, clamping, straight keeps foot = rim", () => {
  for (const kind of VESSEL_KINDS) {
    const d = normalizeDesign({ vessel: kind, ...VESSEL_PRESETS[kind] });
    assert.equal(d.vessel, kind);
    assert.ok(d.diameter >= LIMITS.diameter[0] && d.height >= LIMITS.height[0]);
  }
  const s = normalizeDesign({ vessel: "straight", diameter: 90, foot: 40, belly: 10 });
  assert.equal(s.foot, 90);
  assert.equal(s.belly, 0);
  const t = normalizeDesign({ vessel: "tapered", diameter: 100 });
  assert.equal(t.foot, Math.round((100 * VESSEL_PRESETS.tapered.foot) / VESSEL_PRESETS.tapered.diameter));
  const junk = normalizeDesign({ vessel: "vase", handle: "teapot", foot: 1e9, wall: -3 });
  assert.equal(junk.vessel, "straight");
  assert.equal(junk.handle, "loop");
  assert.equal(junk.wall, LIMITS.wall[0]);
  assert.equal(normalizeDesign({}).wall, VESSEL_PRESETS.straight.wall);
  assert.equal(normalizeDesign({ vessel: "belly", belly: 99 }).belly, LIMITS.belly[1]);
  for (const h of HANDLE_KINDS) assert.equal(normalizeDesign({ handle: h }).handle, h);
});

test("artwork layers are validated, limited and keep unique ids", () => {
  const good = { id: "a1", name: "Me", src: png, iw: 400, ih: 200, width: 60, height: 30 };
  const d = normalizeDesign({
    art: [
      good,
      { ...good, crop: { x: 0.9, y: -1, w: 5, h: 0 }, rotation: 999, knockout: 500, fillColor: "#ABCDEF" },
      { ...good, src: "https://example.com/x.png" },
      { ...good, width: 0 },
      "junk",
    ],
    handleStyle: "art",
    handleArt: "a1",
    seam: 12,
  });
  assert.equal(d.art.length, 2);
  assert.notEqual(d.art[0].id, d.art[1].id);
  const b = d.art[1];
  assert.equal(b.crop.x, 0.9);
  assert.equal(b.crop.y, 0);
  assert.ok(Math.abs(b.crop.w - 0.1) < 1e-9 && b.crop.h === 0.02, "crop stays inside the picture");
  assert.equal(b.rotation, LIMITS.rotation[1]);
  assert.equal(b.knockout, LIMITS.knockout[1]);
  assert.equal(b.fillColor, "#abcdef");
  assert.equal(d.art[0].lock, true);
  assert.equal(d.art[0].hidden, false);
  assert.equal(d.handleArt, "a1");
  assert.equal(d.seam, 12);
  const many = normalizeDesign({ art: Array.from({ length: 20 }, (_, i) => ({ ...good, id: "x" + i })) });
  assert.equal(many.art.length, LIMITS.artLayers);
  assert.equal(normalizeDesign({ art: [good], handleStyle: "art", handleArt: "nope" }).handleArt, undefined);
  // An explicit art list wins over a stale decal.
  assert.equal(normalizeDesign({ art: [], decal: { src: png, width: 1, height: 1 } }).art.length, 0);
  // Round trip through a file keeps every layer setting.
  assert.deepEqual(fromDesignFile(toDesignFile(d)), d);
});
