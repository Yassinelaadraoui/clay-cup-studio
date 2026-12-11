import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

export const APP = pathToFileURL(resolve("dist/index.html")).href;

/** Open the studio on a clean profile (no projects) and wait until it has loaded. */
export async function openFresh(page, { legacy, tour = false } = {}) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(APP);
  await page.evaluate(
    ({ legacy, tour }) =>
      new Promise((done) => {
        localStorage.clear();
        if (!tour) localStorage.setItem("clay-cup-studio-tour-done", "1");
        if (legacy) localStorage.setItem("clay-cup-studio-v1", JSON.stringify(legacy));
        const q = indexedDB.deleteDatabase("clay-cup-studio");
        q.onsuccess = q.onerror = q.onblocked = () => done();
      }),
    { legacy, tour },
  );
  await page.reload();
  await ready(page);
  return errors;
}
export const ready = (page) => page.waitForSelector("html[data-ready]");
export const design = (page) => page.evaluate(() => JSON.parse(JSON.stringify(globalThis.claycup.app.state)));
/** Wait for the debounced autosave to finish. */
export const settle = (page) => page.waitForTimeout(700);
export const openProjects = (page) => page.evaluate(() => (document.querySelector(".projects").open = true));
