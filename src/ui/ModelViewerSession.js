// ===== ModelViewerSession.js =====
// Keeps the open Model View (unit, animation, ...) across a page reload, hard
// ones included. sessionStorage: this tab only, cleared by the Back button.

const KEY = 'shatteredArms.modelViewer';

export const ModelViewerSession = {
  load() {
    try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; }
  },
  save(state) {
    try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage blocked */ }
  },
  clear() {
    try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
  }
};
