// Entry point. Importing a module wires up its controls; boot() loads the saved project.
import { app } from "./app.mjs";
import { $, download, notice } from "./util.mjs";
import { camera, redraw } from "./scene.mjs";
import { exportModel } from "./export.mjs";
import { paintTrace, sync } from "./editor.mjs";
import "./artwork.mjs";
import "./print.mjs";
import { paintClay } from "./workbench.mjs";
import { initDrafts, loadInitialDesign } from "./drafts.mjs";

$("export-3d").onclick = async () => {
  const button = $("export-3d"),
    format = $("export-format").value,
    status = $("export-status");
  button.disabled = true;
  status.textContent = "Preparing the 3D model…";
  try {
    const item = await exportModel(format);
    download(item.blob, item.name);
    status.textContent = "Downloaded " + item.name;
  } catch (e) {
    status.textContent = "Export could not finish. " + e.message;
  } finally {
    button.disabled = false;
  }
};

function registerServiceWorker() {
  // Service workers only run over http(s); opening index.html as a file keeps working without one.
  if (!("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) return;
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

async function boot() {
  initDrafts();
  await loadInitialDesign();
  sync();
  redraw();
  camera(0.26);
  paintTrace();
  paintClay();
  registerServiceWorker();
  document.documentElement.dataset.ready = "true";
}

boot().catch((e) => {
  notice("The studio could not start: " + e.message);
  console.error(e);
});

// Handy for debugging and for the automated tests.
globalThis.claycup = { app };
