// Starter design picker. Each starter opens as a NEW project (never over the current one), with the
// placeholder portrait selected so Replace picture swaps in her own art in one step.
import { $, txt } from "./util.mjs";
import { STARTERS } from "./samples.mjs";
import { startDraft } from "./drafts.mjs";
import { silhouette } from "./vessel-ui.mjs";
import { VESSEL_PRESETS } from "./vessel.mjs";
import { selectArt } from "./artwork.mjs";

let built = false;
export function syncStarters() {
  if (built) return;
  built = true;
  const list = $("starter-list");
  for (const s of STARTERS) {
    const b = document.createElement("button");
    b.className = "starter";
    b.dataset.starter = s.id;
    const design = s.build();
    b.append(
      silhouette({ ...VESSEL_PRESETS[design.vessel], ...design }, 48),
      txt("strong", s.name),
      txt("small", s.text),
    );
    b.onclick = async () => {
      await startDraft(s.build(), "“" + s.name + "” opened as a new project");
      selectArt(0);
    };
    list.append(b);
  }
}
