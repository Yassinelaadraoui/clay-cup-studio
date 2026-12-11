// Named drafts kept in this browser's IndexedDB. Nothing leaves the device.
// Older versions kept a single design in localStorage under LEGACY_KEY; it is imported once
// and left in place so an older copy of the app can still open it.
import { normalizeDesign } from "./draft.mjs";

export const LEGACY_KEY = "clay-cup-studio-v1";
const CURRENT_KEY = "clay-cup-studio-current";
const DB_NAME = "clay-cup-studio",
  STORE = "drafts";

let dbPromise = null;
let fallback = null; // in-memory store when IndexedDB is unavailable (private mode, old browsers)

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: "id" });
      store.createIndex("updatedAt", "updatedAt");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Draft storage is busy in another tab."));
  }).catch((e) => {
    fallback = fallback || new Map();
    throw e;
  });
  return dbPromise;
}

function tx(mode, run) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode),
          store = t.objectStore(STORE);
        let result;
        Promise.resolve(run(store)).then((r) => (result = r));
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error("Storage write was cancelled."));
      }),
  );
}
const req = (r) =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

export const newId = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);

export async function listDrafts() {
  try {
    const all = await tx("readonly", (s) => req(s.getAll()));
    return all
      .map(({ id, name, updatedAt, thumb }) => ({ id, name, updatedAt, thumb }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [...(fallback?.values() || [])]
      .map(({ id, name, updatedAt }) => ({ id, name, updatedAt }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }
}

export async function loadDraft(id) {
  let rec;
  try {
    rec = await tx("readonly", (s) => req(s.get(id)));
  } catch {
    rec = fallback?.get(id);
  }
  return rec ? { id: rec.id, design: normalizeDesign(rec.design) } : null;
}

/** Save a draft. Throws if the browser refused to store it (e.g. storage full). */
export async function saveDraft(id, design, thumb = "") {
  const rec = { id, name: design.name, updatedAt: Date.now(), design, thumb };
  try {
    await tx("readwrite", (s) => req(s.put(rec)));
  } catch (e) {
    if (!fallback) throw e;
    fallback.set(id, rec);
    throw new Error("This browser is not keeping drafts. Save the design to a file before closing.");
  }
  setCurrentId(id);
}

export async function deleteDraft(id) {
  try {
    await tx("readwrite", (s) => req(s.delete(id)));
  } catch {
    fallback?.delete(id);
  }
}

export function currentId() {
  try {
    return localStorage.getItem(CURRENT_KEY);
  } catch {
    return null;
  }
}
export function setCurrentId(id) {
  try {
    localStorage.setItem(CURRENT_KEY, id);
  } catch {}
}

/** Read the pre-IndexedDB single design, if any. */
export function readLegacyDraft() {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    return raw ? normalizeDesign(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** Ask the browser not to evict drafts under storage pressure. Best effort. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
