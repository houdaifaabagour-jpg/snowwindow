'use strict';

/* Which windows are allowed to collect snow. */

const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../renderer/window-filter.js');

const bounds = { x: 0, y: 0, width: 1728, height: 1117 };
const mac = { isMac: true, selfPid: 999 };
const win = { isMac: false, selfPid: 999 };

const windowAt = (over) => ({
  id: 1,
  pid: 4242,
  z: 0,
  x: 0,
  y: 33,
  w: 1728,
  h: 1000,
  ...over,
});

test('an ordinary window becomes a ledge in display coordinates', () => {
  const out = F.filterWindows([windowAt({ x: 100, y: 150 })], bounds, mac);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { id: 1, z: 0, x: 100, y: 150, w: 1728, h: 1000 });
});

test('a window that hides the menu bar is a full-screen app and is skipped', () => {
  // macOS full screen: the window starts at the very top of the screen, so the
  // clock, Wi-Fi and battery disappear. Nothing should pile on it.
  assert.deepEqual(F.filterWindows([windowAt({ y: 0 })], bounds, mac), []);
  assert.deepEqual(F.filterWindows([windowAt({ y: 4 })], bounds, mac), []);
  assert.equal(F.filterWindows([windowAt({ y: 25 })], bounds, mac).length, 1);
  assert.equal(F.filterWindows([windowAt({ y: 33 })], bounds, mac).length, 1);
});

test('on Windows there is no menu bar, so a maximized window still counts', () => {
  const out = F.filterWindows([windowAt({ y: 0, w: 1728, h: 1040 })], bounds, win);
  assert.equal(out.length, 1, 'a maximized window leaves the taskbar visible');
});

test('edge-to-edge windows are skipped on both platforms', () => {
  const full = windowAt({ x: 0, y: 0, w: 1728, h: 1117 });
  assert.deepEqual(F.filterWindows([full], bounds, mac), []);
  assert.deepEqual(F.filterWindows([full], bounds, win), []);
});

test('windows on another display are ignored', () => {
  const off = windowAt({ x: 1728, y: 100 });
  assert.deepEqual(F.filterWindows([off], bounds, mac), []);
  // ...but the same window belongs to the other display
  assert.equal(
    F.filterWindows([off], { x: 1728, y: 0, width: 2560, height: 1440 }, mac).length,
    1
  );
});

test('our own overlay is never a ledge', () => {
  assert.deepEqual(F.filterWindows([windowAt({ pid: 999 })], bounds, mac), []);
  assert.equal(F.filterWindows([windowAt({ pid: 1000 })], bounds, mac).length, 1);
});

test('turning window snow off returns nothing at all', () => {
  assert.deepEqual(F.filterWindows([windowAt({})], bounds, { ...mac, enabled: false }), []);
});

test('depth order survives, and falls back to list order', () => {
  const out = F.filterWindows(
    [windowAt({ id: 4, z: 0 }), windowAt({ id: 5, z: 1 }), windowAt({ id: 6, z: undefined })],
    bounds,
    mac
  );
  assert.deepEqual(
    out.map((w) => [w.id, w.z]),
    [
      [4, 0],
      [5, 1],
      [6, 2],
    ]
  );
});

test('a window partly off the left edge is kept and clipped', () => {
  const out = F.filterWindows([windowAt({ x: -300, y: 200, w: 900 })], bounds, mac);
  assert.equal(out.length, 1);
});

test('a full-screen window occludes background windows and desktop icons behind it', () => {
  const full = windowAt({ id: 1, z: 0, x: 0, y: 0, w: 1728, h: 1117 });
  const behindWin = windowAt({ id: 2, z: 1, x: 100, y: 150, w: 600, h: 400 });
  const behindIcon = { id: -5, pid: 0, z: 2, x: 40, y: 80, w: 72, h: 72, kind: 'icon' };
  assert.deepEqual(F.filterWindows([full, behindWin, behindIcon], bounds, win), []);
});
