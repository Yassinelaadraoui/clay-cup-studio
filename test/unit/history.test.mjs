import { test } from "node:test";
import assert from "node:assert/strict";
import { createHistory } from "../../src/history.mjs";

const h = () => createHistory({ clone: (s) => ({ ...s }), same: (a, b) => a.v === b.v, limit: 3 });

test("undo and redo walk committed states", () => {
  const history = h();
  history.reset({ v: 0 });
  assert.equal(history.canUndo, false);
  history.commit({ v: 1 });
  history.commit({ v: 2 });
  assert.deepEqual(history.undo({ v: 2 }), { v: 1 });
  assert.deepEqual(history.undo({ v: 1 }), { v: 0 });
  assert.equal(history.undo({ v: 0 }), null);
  assert.deepEqual(history.redo({ v: 0 }), { v: 1 });
  assert.deepEqual(history.redo({ v: 1 }), { v: 2 });
  assert.equal(history.canRedo, false);
});

test("unchanged commits are ignored, new commits clear redo, and the stack is bounded", () => {
  const history = h();
  history.reset({ v: 0 });
  assert.equal(history.commit({ v: 0 }), false);
  history.commit({ v: 1 });
  history.undo({ v: 1 });
  history.commit({ v: 5 });
  assert.equal(history.canRedo, false);
  for (let i = 6; i < 12; i++) history.commit({ v: i });
  let n = 0;
  let cur = { v: 11 };
  while ((cur = history.undo(cur))) n++;
  assert.equal(n, 3);
});
