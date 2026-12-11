// Undo / redo for whole-design snapshots. Pure: callers pass in clone and equality functions.
export function createHistory({ clone, same, limit = 60 }) {
  let base = null;
  const undoStack = [],
    redoStack = [];
  return {
    /** Start fresh, e.g. after switching drafts. */
    reset(state) {
      base = clone(state);
      undoStack.length = redoStack.length = 0;
    },
    /** Record that the design settled into a new state. Returns true if something changed. */
    commit(state) {
      if (base && same(base, state)) return false;
      if (base) {
        undoStack.push(base);
        if (undoStack.length > limit) undoStack.shift();
      }
      base = clone(state);
      redoStack.length = 0;
      return true;
    },
    undo(current) {
      if (!undoStack.length) return null;
      redoStack.push(clone(current));
      base = undoStack.pop();
      return clone(base);
    },
    redo(current) {
      if (!redoStack.length) return null;
      undoStack.push(clone(current));
      base = redoStack.pop();
      return clone(base);
    },
    get canUndo() {
      return undoStack.length > 0;
    },
    get canRedo() {
      return redoStack.length > 0;
    },
  };
}
