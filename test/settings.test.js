'use strict';

/* Settings model: validation, display selection, stop-time schedule. */

const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../renderer/settings-model.js');

const displays = [
  { id: 1, primary: true, internal: true, width: 1728, height: 1117 },
  { id: 2, primary: false, internal: false, width: 2560, height: 1440 },
];

const at = (h, m = 0) => {
  const d = new Date(2026, 10, 26, h, m, 0, 0); // 26 Nov 2026, local time
  return d.getTime();
};

test('empty and garbage input falls back to the defaults', () => {
  for (const raw of [undefined, null, 42, 'nope', []]) {
    const s = S.normalize(raw);
    assert.equal(s.enabled, true);
    assert.equal(s.intensity, 'medium');
    assert.equal(s.fallSpeed, 1);
    assert.equal(s.displayMode, 'all');
    assert.deepEqual(s.displayIds, []);
    assert.deepEqual(s.schedule, { enabled: false, until: null });
  }
});

test('fall speed is clamped and rounded to one decimal', () => {
  assert.equal(S.normalize({ fallSpeed: 99 }).fallSpeed, 3);
  assert.equal(S.normalize({ fallSpeed: 0.01 }).fallSpeed, 0.3);
  assert.equal(S.normalize({ fallSpeed: 1.47 }).fallSpeed, 1.5);
  assert.equal(S.normalize({ fallSpeed: '2' }).fallSpeed, 1, 'strings are not numbers');
  assert.equal(S.speedMultiplier({ fallSpeed: 2.5 }), 2.5);
  assert.equal(S.speedMultiplier({}), 1);
});

test('unknown intensity and display mode are replaced, not trusted', () => {
  assert.equal(S.normalize({ intensity: 'hurricane' }).intensity, 'medium');
  assert.equal(S.normalize({ intensity: 'blizzard' }).intensity, 'blizzard');
  assert.equal(S.normalize({ displayMode: 'some' }).displayMode, 'all');
  assert.equal(S.normalize({ displayMode: 'selected' }).displayMode, 'selected');
});

test('window-top snow is on unless it is explicitly off', () => {
  assert.equal(S.normalize({}).windowSnow, true);
  assert.equal(S.normalize({ windowSnow: false }).windowSnow, false);
  assert.equal(S.normalize({ windowSnow: 'no' }).windowSnow, true);
});

test('grow time and idle delay are clamped to sane seconds', () => {
  assert.equal(S.normalize({ growSeconds: 5 }).growSeconds, 60);
  assert.equal(S.normalize({ growSeconds: 99999 }).growSeconds, 1800);
  assert.equal(S.normalize({ idleDelaySec: -5 }).idleDelaySec, 5);
});

test('display ids are de-duplicated and must be numbers', () => {
  const s = S.normalize({ displayMode: 'selected', displayIds: [2, 2, 1, 'x', null, 3.5] });
  assert.deepEqual(s.displayIds, [2, 1, 3.5]);
});

test('all-screens mode uses every display', () => {
  assert.deepEqual(S.activeDisplayIds(S.normalize({}), displays), [1, 2]);
});

test('selected mode uses only the chosen displays', () => {
  const s = S.normalize({ displayMode: 'selected', displayIds: [1] });
  assert.deepEqual(S.activeDisplayIds(s, displays), [1]);
  assert.equal(S.isDisplayEnabled(s, 1, displays), true);
  assert.equal(S.isDisplayEnabled(s, 2, displays), false);
});

test('selected but unavailable ids fall back to the main display', () => {
  const s = S.normalize({ displayMode: 'selected', displayIds: [99] });
  assert.deepEqual(S.activeDisplayIds(s, displays), [1], 'never silently invisible');
});

test('turning one screen off from all-screens keeps the others on', () => {
  let s = S.normalize({});
  s = S.setDisplay(s, 2, false, displays);
  assert.equal(s.displayMode, 'selected');
  assert.deepEqual(S.activeDisplayIds(s, displays), [1]);

  s = S.setDisplay(s, 2, true, displays);
  assert.deepEqual(S.activeDisplayIds(s, displays).sort(), [1, 2]);
});

test('turning off the last screen falls back to the main one', () => {
  let s = S.normalize({ displayMode: 'selected', displayIds: [2] });
  s = S.setDisplay(s, 2, false, displays);
  assert.deepEqual(S.activeDisplayIds(s, displays), [1]);
});

test('main-only and all-screens shortcuts', () => {
  assert.deepEqual(
    S.activeDisplayIds(S.selectPrimaryDisplay(S.normalize({}), displays), displays),
    [1]
  );
  assert.deepEqual(
    S.activeDisplayIds(S.selectAllDisplays(S.normalize({ displayMode: 'selected', displayIds: [2] })), displays),
    [1, 2]
  );
});

test('a schedule with no usable end time is off', () => {
  assert.equal(S.normalize({ schedule: { enabled: true, until: null } }).schedule.enabled, false);
  assert.equal(S.normalize({ schedule: { enabled: true, until: 'soon' } }).schedule.enabled, false);
  assert.equal(S.scheduleRemainingMs(S.normalize({}), at(12)), null);
});

test('the countdown and expiry follow wall-clock time', () => {
  const s = S.normalize({ schedule: { enabled: true, until: at(23) } });
  assert.equal(S.scheduleRemainingMs(s, at(22)), 60 * 60 * 1000);
  assert.equal(S.isScheduleExpired(s, at(22)), false);
  assert.equal(S.isScheduleExpired(s, at(23)), true, 'expires exactly on the minute');
  assert.equal(S.isScheduleExpired(s, at(23, 30)), true);
});

test('describing the schedule: off, counting down, ended', () => {
  const off = S.normalize({});
  assert.equal(S.describeSchedule(off, at(22)), 'Snow runs until you turn it off');

  const live = S.normalize({ schedule: { enabled: true, until: at(23) } });
  assert.equal(S.describeSchedule(live, at(22)), 'Snow stops at 23:00 · 1h left');
  assert.equal(S.describeSchedule(live, at(22, 15)), 'Snow stops at 23:00 · 45m left');
  assert.equal(S.describeSchedule(live, at(23)), 'Schedule ended');
});

test('a fired schedule turns snow off and disarms itself', () => {
  const before = S.normalize({ schedule: { enabled: true, until: at(9) } });
  const after = S.applyExpiry(before);
  assert.equal(after.enabled, false);
  assert.deepEqual(after.schedule, { enabled: false, until: null });
  assert.equal(S.isScheduleExpired(after, at(10)), false, 'must not fire twice');
});

test('durations read like a person wrote them', () => {
  assert.equal(S.formatDuration(45 * 1000), '45s');
  assert.equal(S.formatDuration(60 * 1000), '1m');
  assert.equal(S.formatDuration(90 * 1000), '2m');
  assert.equal(S.formatDuration(59 * 60 * 1000), '59m');
  assert.equal(S.formatDuration(60 * 60 * 1000), '1h');
  assert.equal(S.formatDuration(90 * 60 * 1000), '1h 30m');
  assert.equal(S.formatDuration(-5000), '0s');
});

test('audio settings default on and clamp volumes between 0 and 100', () => {
  const def = S.normalize({});
  assert.equal(def.soundEnabled, true);
  assert.equal(def.sfxVolume, 55);
  assert.equal(def.bellsVolume, 75);
  assert.equal(def.iceVolume, 65);
  assert.equal(def.flowVolume, 60);
  assert.equal(def.musicEnabled, true);
  assert.equal(def.musicVolume, 30);
  assert.equal(def.breezeVolume, 35);
  assert.equal(def.musicStyle, 'flowmusic');

  const custom = S.normalize({
    soundEnabled: false,
    sfxVolume: 150,
    bellsVolume: -5,
    iceVolume: 82.4,
    flowVolume: 200,
    musicEnabled: false,
    musicVolume: -10,
    breezeVolume: 95,
    musicStyle: 'musicbox',
  });
  assert.equal(custom.soundEnabled, false);
  assert.equal(custom.sfxVolume, 100);
  assert.equal(custom.bellsVolume, 0);
  assert.equal(custom.iceVolume, 82);
  assert.equal(custom.flowVolume, 100);
  assert.equal(custom.musicEnabled, false);
  assert.equal(custom.musicVolume, 0);
  assert.equal(custom.breezeVolume, 95);
  assert.equal(custom.musicStyle, 'musicbox');
  assert.equal(S.normalize({ musicStyle: 'invalid' }).musicStyle, 'flowmusic');
});

test('waterfall cursor settings validate ranges, style, and global shortcut', () => {
  const def = S.normalize({});
  assert.equal(def.waterfallMode, false);
  assert.equal(def.waterfallWidth, 90);
  assert.equal(def.waterfallPower, 2.5);
  assert.equal(def.waterfallStyle, 'aqua');
  assert.equal(def.waterfallShortcut, 'CommandOrControl+Alt+W');

  const custom = S.normalize({
    waterfallMode: true,
    waterfallWidth: 999,
    waterfallPower: 4.3,
    waterfallStyle: 'aurora',
    waterfallShortcut: 'Ctrl+Shift+W',
  });
  assert.equal(custom.waterfallMode, true);
  assert.equal(custom.waterfallWidth, 220);
  assert.equal(custom.waterfallPower, 4.5);
  assert.equal(custom.waterfallStyle, 'aurora');
  assert.equal(custom.waterfallShortcut, 'Ctrl+Shift+W');

  assert.equal(S.normalize({ waterfallShortcut: '' }).waterfallShortcut, '');
  assert.equal(S.normalize({ waterfallShortcut: 'Not+Valid+Key!!!' }).waterfallShortcut, 'CommandOrControl+Alt+W');
  assert.equal(S.normalize({ waterfallStyle: 'lava' }).waterfallStyle, 'aqua');
});
