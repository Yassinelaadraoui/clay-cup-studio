// Shared mutable editor state. Modules import `app` and read or replace its fields.
export const app = {
  /** The design being edited (see draft.mjs for its shape). */
  state: null,
  /** Id of the draft in browser storage that `state` belongs to. */
  draftId: null,
  /** Index of the selected clay layer. */
  selected: 0,
  /** True when the selection was made on the 3D mug, so it is highlighted there. */
  previewPicked: false,
  selectedTab: "pieces",
};
