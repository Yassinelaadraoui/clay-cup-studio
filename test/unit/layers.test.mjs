import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../../src/layers.mjs";

const band = { top: 44, bottom: -44 };
const C = Math.PI * 84;
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);
const make = (opts = {}) =>
  L.newLayer("data:image/png;base64,AA==", 400, 200, { band, circumference: C, ...opts });

test("a new picture keeps its proportions; the first one fills the wrap", () => {
  const first = make({ first: true });
  assert.equal(first.fill, "wrap");
  close(first.height, 88, "fits the print band");
  close(first.width / first.height, 2, "aspect");
  const next = make();
  assert.equal(next.fill, "none");
  assert.ok(next.width <= C * 0.3 + 1e-9 && next.height <= 82 + 1e-9);
  close(next.width / next.height, 2, "aspect");
  assert.equal(next.x, 0);
});

test("width, height and crop keep the aspect ratio unless unlocked", () => {
  const a = make();
  L.setWidth(a, 60);
  close(a.height, 30, "locked height");
  L.setCrop(a, { x: 0.25, w: 0.5 });
  close(a.width / a.height, 1, "cropped half the width -> square");
  close(a.height, 30, "crop keeps the height");
  L.lockAspect(a, false);
  L.setWidth(a, 90);
  close(a.height, 30, "unlocked: height stays");
  L.lockAspect(a, true);
  close(a.width, 30, "relocking restores the picture's ratio");
});

test("fit height, fit width and reset are reversible settings", () => {
  const a = make();
  a.rotation = 30;
  a.knockout = 40;
  a.fillColor = "#ff0000";
  L.setCrop(a, { x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
  L.fitHeight(a, band);
  close(a.height, 88, "fit height");
  assert.equal(a.rotation, 0);
  L.fitWidth(a, C);
  close(a.width, C, "fit width");
  L.resetEdits(a, band, C);
  assert.deepEqual(a.crop, { x: 0, y: 0, w: 1, h: 1 });
  assert.equal(a.knockout, 0);
  assert.equal(a.fillColor, undefined);
  close(a.width / a.height, 2, "back to the original ratio");
});

test("replacing the picture keeps its place and height", () => {
  const a = make();
  a.x = 33;
  a.y = -7;
  a.rotation = 12;
  const h = a.height;
  L.replacePicture(a, "data:image/png;base64,BB==", 300, 600);
  assert.equal(a.x, 33);
  assert.equal(a.y, -7);
  assert.equal(a.rotation, 12);
  close(a.height, h, "height kept");
  close(a.width, h / 2, "new picture's ratio");
});

test("hit testing follows rotation and wraps round the mug", () => {
  const a = make();
  a.width = 40;
  a.height = 10;
  a.x = C / 2 - 5; // straddles the back
  assert.ok(L.hitLayer(a, -C / 2 + 5, 0, C), "seen across the back");
  assert.ok(!L.hitLayer(a, 0, 0, C));
  a.x = 0;
  a.rotation = 90;
  assert.ok(L.hitLayer(a, 0, 15, C), "rotated: tall");
  assert.ok(!L.hitLayer(a, 15, 0, C), "rotated: narrow");
  const b = make();
  b.hidden = true;
  assert.equal(L.layerAt([a, b], 0, 0, C), 0, "hidden layers are not picked");
  b.hidden = false;
  assert.equal(L.layerAt([a, b], 0, 0, C), 1, "top layer first");
  assert.equal(L.layerAt([a, b], 100, 40, C), -1);
});

test("layer order moves within bounds", () => {
  const art = [make(), make(), make()];
  const ids = art.map((a) => a.id);
  assert.equal(L.moveLayer(art, 0, 1), 1);
  assert.deepEqual(
    art.map((a) => a.id),
    [ids[1], ids[0], ids[2]],
  );
  assert.equal(L.moveLayer(art, 2, 1), 2);
  assert.equal(L.moveLayer(art, 0, -1), 0);
  assert.equal(L.wrapX(C / 2 + 1, C) + C / 2, 1);
  assert.equal(L.hasArtwork({ art: [{ ...art[0], hidden: true }] }), false);
  assert.equal(L.hasArtwork({ art }), true);
});
