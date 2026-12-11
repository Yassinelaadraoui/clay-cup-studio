// Saving: debounced autosave to browser storage, named drafts, design files, and undo / redo.
import { app } from "./app.mjs";
import { $, clamp, download, notice, safeName } from "./util.mjs";
import { cloneDesign, fromDesignFile, normalizeDesign, sameDesign, toDesignFile } from "./draft.mjs";
import { createHistory } from "./history.mjs";
import * as store from "./storage.mjs";
import { blankDesign, sampleDesign } from "./samples.mjs";
import { sync } from "./editor.mjs";
import { camera, redraw } from "./scene.mjs";

/* global __APP_VERSION__ */
export const VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const SAVE_DELAY = 300;
const history = createHistory({ clone: cloneDesign, same: sameDesign });
let saveTimer = null,
  pendingMessage = "Saved on this device",
  saving = Promise.resolve();

/**
 * Note that the design changed. Saving waits until edits pause (e.g. a slider is released),
 * so dragging stays smooth and one drag becomes one undo step.
 */
export function persist(message = "Saved on this device") {
  pendingMessage = message;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, SAVE_DELAY);
}

/** Save now. Safe to call at any time; returns when the write finished. */
export function flush() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!app.state || !app.draftId) return saving;
  history.commit(app.state);
  updateHistoryButtons();
  const id = app.draftId,
    snapshot = cloneDesign(app.state),
    message = pendingMessage;
  saving = saving
    .then(() => store.saveDraft(id, snapshot))
    .then(
      () => {
        notice(message);
        const option = $("draft-list").querySelector(`option[value="${CSS.escape(id)}"]`);
        if (option && option.textContent !== snapshot.name) option.textContent = snapshot.name;
      },
      (e) =>
        notice(
          e?.message?.startsWith("This browser")
            ? e.message
            : "This browser did not save the design. Use Save to file before closing.",
        ),
    );
  return saving;
}

function show(design, message) {
  app.state = design;
  app.selected = clamp(app.selected, 0, Math.max(0, design.layers.length - 1));
  app.previewPicked = false;
  sync();
  redraw();
  if (message) notice(message);
}

function updateHistoryButtons() {
  $("undo-design").disabled = !history.canUndo && !saveTimer;
  $("redo-design").disabled = !history.canRedo;
}

export function undo() {
  flush();
  const prev = history.undo(app.state);
  if (!prev) return;
  show(prev);
  persist("Undone · saved on this device");
  updateHistoryButtons();
}
export function redo() {
  flush();
  const next = history.redo(app.state);
  if (!next) return;
  show(next);
  persist("Redone · saved on this device");
  updateHistoryButtons();
}

async function refreshDraftList() {
  const list = await store.listDrafts(),
    select = $("draft-list");
  select.replaceChildren(
    ...list.map((d) => {
      const o = document.createElement("option");
      o.value = d.id;
      o.textContent = d.name;
      return o;
    }),
  );
  select.value = app.draftId;
  $("draft-delete").disabled = list.length < 2;
}

/** Start a new named draft. The previous design stays in the draft list. */
async function startDraft(design, message) {
  await flush();
  app.draftId = store.newId();
  app.selected = 0;
  show(normalizeDesign(design), message);
  history.reset(app.state);
  updateHistoryButtons();
  camera(0.24);
  pendingMessage = message;
  await flush();
  await refreshDraftList();
}

async function openDraft(id) {
  await flush();
  const loaded = await store.loadDraft(id);
  if (!loaded) {
    notice("That design could not be opened.");
    return refreshDraftList();
  }
  app.draftId = loaded.id;
  app.selected = 0;
  store.setCurrentId(loaded.id);
  show(loaded.design, "Opened “" + loaded.design.name + "”");
  history.reset(app.state);
  updateHistoryButtons();
  camera(0.24);
}

async function deleteCurrent() {
  const list = await store.listDrafts();
  if (list.length < 2) return;
  if (!confirm("Delete “" + app.state.name + "” from this device? This cannot be undone.")) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  await saving;
  await store.deleteDraft(app.draftId);
  const next = list.find((d) => d.id !== app.draftId);
  await openDraft(next.id);
  await refreshDraftList();
}

async function saveFile() {
  await flush();
  const blob = new Blob([toDesignFile(app.state, VERSION)], { type: "application/json" });
  download(blob, safeName(app.state.name, "clay-mug") + ".claycup.json");
  notice("Design file downloaded · keep it as a backup");
}

async function openFile(file) {
  if (!file) return;
  if (file.size > 40 * 1024 * 1024) return notice("That file is too large to be a design.");
  try {
    const design = fromDesignFile(await file.text());
    await startDraft(design, "Opened “" + design.name + "” from a file");
  } catch (e) {
    notice(e.message);
  }
}

/** Load the last design (or migrate the old single draft, or start from the sample). */
export async function loadInitialDesign() {
  store.requestPersistence();
  let loaded = null;
  const id = store.currentId();
  if (id) loaded = await store.loadDraft(id);
  if (!loaded) {
    const list = await store.listDrafts();
    if (list.length) loaded = await store.loadDraft(list[0].id);
  }
  if (!loaded) {
    const legacy = store.readLegacyDraft();
    loaded = { id: store.newId(), design: legacy || sampleDesign() };
    app.draftId = loaded.id;
    app.state = loaded.design;
    await flush();
  }
  app.draftId = loaded.id;
  app.state = loaded.design;
  store.setCurrentId(loaded.id);
  history.reset(app.state);
  updateHistoryButtons();
  await refreshDraftList();
}

export function initDrafts() {
  $("undo-design").onclick = undo;
  $("redo-design").onclick = redo;
  $("draft-list").onchange = () => openDraft($("draft-list").value);
  $("blank").onclick = () => startDraft(blankDesign(), "New blank mug · saved on this device");
  $("preset").onclick = () => startDraft(sampleDesign(), "Sample loaded as a new design");
  $("draft-delete").onclick = deleteCurrent;
  $("file-save").onclick = saveFile;
  $("file-open").onchange = async () => {
    await openFile($("file-open").files[0]);
    $("file-open").value = "";
  };
  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const t = e.target;
    if (t instanceof HTMLInputElement && t.type === "text") return;
    if (t instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) undo();
    else if ((k === "z" && e.shiftKey) || k === "y") redo();
    else return;
    e.preventDefault();
  });
  // Save immediately when the tab is hidden or closed, so a pending edit is not lost.
  addEventListener("pagehide", () => saveTimer && flush());
  document.addEventListener("visibilitychange", () => document.hidden && saveTimer && flush());
  $("version").textContent = "Version " + VERSION;
}
