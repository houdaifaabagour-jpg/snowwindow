'use strict';

/* Decides which windows are allowed to collect snow.
 *
 * Rules:
 *   - only windows that touch this display
 *   - never our own overlay
 *   - never a full-screen app: on macOS those hide the menu bar (clock,
 *     Wi-Fi, battery) and on Windows they cover the whole display, and snow
 *     over a film or a game is just in the way
 *   - coordinates are returned local to the display
 */

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WindowFilter = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MENU_BAR_INSET = 8; // px: a window top above this is covering the menu bar

  function filterWindows(windows, bounds, options) {
    const opts = options || {};
    const isMac = opts.isMac === true;
    const selfPid = Number.isFinite(opts.selfPid) ? opts.selfPid : -1;
    const list = Array.isArray(windows) ? windows : [];
    const out = [];
    if (opts.enabled === false) return out;

    const menuBarInset = isMac ? MENU_BAR_INSET : 0;

    for (const w of list) {
      if (!w || typeof w !== 'object') continue;
      if (w.pid === selfPid) continue;

      if (w.x + w.w <= bounds.x || w.x >= bounds.x + bounds.width) continue;
      if (w.y + w.h <= bounds.y || w.y >= bounds.y + bounds.height) continue;

      const x = w.x - bounds.x;
      const y = w.y - bounds.y;

      if (y < menuBarInset) {
        if (w.w >= bounds.width - 2 && w.h >= bounds.height - 2) break; // full-screen occludes behind
        continue; // covers the menu bar → full screen
      }
      if (w.w >= bounds.width - 2 && w.h >= bounds.height - 2) {
        if (x <= 2 && y <= 2) break; // edge-to-edge window hides everything behind it
        continue;
      }

      const item = {
        id: w.id,
        z: Number.isFinite(w.z) ? w.z : out.length,
        x,
        y,
        w: w.w,
        h: w.h,
      };
      if (w.kind) item.kind = w.kind;
      out.push(item);
    }

    return out;
  }

  return { MENU_BAR_INSET, filterWindows };
});
