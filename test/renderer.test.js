'use strict';

/* Integration test for the real renderer script.
 *
 * snow.js is loaded into a sandbox with a stubbed canvas, window and IPC
 * bridge, then driven through the same tick + animation-frame loop the app
 * runs. This catches wiring mistakes (typos, missing globals, wrong order)
 * that unit tests on the maths cannot.  Run: npm test
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SnowMath = require('../renderer/snow-math.js');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'snow.js'), 'utf8');

function makeCtx() {
  const gradient = { addColorStop() {} };
  const target = {
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    canvas: null,
  };
  return new Proxy(target, {
    get(t, key) {
      if (key in t) return t[key];
      return () => {};
    },
    set(t, key, value) {
      t[key] = value;
      return true;
    },
  });
}

function makeCanvas() {
  return { width: 0, height: 0, style: {}, getContext: () => makeCtx() };
}

function loadRenderer({ width = 1600, height = 900 } = {}) {
  let clock = 0;
  let rafCallback = null;
  const bridge = { onSettings: null, onTick: null, onCommand: null };

  const sandbox = {
    console,
    Math,
    Float32Array,
    performance: { now: () => clock },
    requestAnimationFrame: (cb) => {
      rafCallback = cb;
      return 1;
    },
    document: {
      getElementById: () => makeCanvas(),
      createElement: () => makeCanvas(),
      addEventListener() {},
      hidden: false,
    },
  };

  sandbox.window = {
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: 2,
    SNOWSCREEN_DEBUG: true,
    SnowMath,
    addEventListener() {},
    snowscreen: {
      onSettings: (cb) => {
        bridge.onSettings = cb;
      },
      onTick: (cb) => {
        bridge.onTick = cb;
      },
      onCommand: (cb) => {
        bridge.onCommand = cb;
      },
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox, { filename: 'snow.js' });

  const api = {
    sandbox,
    settings: (s) => bridge.onSettings(s),
    tick: (data) => bridge.onTick(data),
    command: (name) => bridge.onCommand(name),
    /** advance N animation frames of 16.7ms each */
    run(frames = 1, ms = 1000 / 60) {
      for (let i = 0; i < frames; i++) {
        clock += ms;
        const cb = rafCallback;
        rafCallback = null;
        cb(clock);
      }
    },
    snow: () => sandbox.window.__snow,
    meanDepth() {
      const d = sandbox.window.__snow.depth();
      let sum = 0;
      for (let i = 0; i < d.length; i++) sum += d[i];
      return sum / d.length;
    },
  };
  return api;
}

const DEFAULTS = {
  enabled: true,
  intensity: 'medium',
  snowDay: true,
  thawOnReturn: true,
  melt: false,
  idleDelaySec: 20,
  growSeconds: 210,
};

test('renderer boots and draws frames without throwing', () => {
  const app = loadRenderer();
  assert.ok(app.snow(), 'debug hook should be exposed in debug builds');
  app.settings(DEFAULTS);
  app.run(30);
  assert.ok(app.snow().flakes().length > 100, 'flakes should be alive');
});

test('flakes fall and settle into the drift', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.tick({ x: 800, y: 400, inside: true, idleSec: 0 });
  const before = app.meanDepth();
  app.run(60 * 30);
  const after = app.meanDepth();
  assert.ok(after > before, `drift should grow (${before} -> ${after})`);
});

test('idle time buries the screen, then the pointer digs it back out', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);

  // five minutes away at 60 fps, with the pointer parked off-screen
  for (let i = 0; i < 60 * 300; i++) {
    if (i % 2 === 0) app.tick({ x: -500, y: -500, inside: false, idleSec: 20 + i / 60 });
    app.run(1);
  }

  const buried = app.meanDepth();
  assert.ok(buried > 900 * 0.5, `expected a buried screen, got ${Math.round(buried)}px`);

  // come back and sweep across the drift for a second
  let x = 200;
  for (let i = 0; i < 60; i++) {
    app.tick({ x, y: 900 - buried + 10, inside: true, idleSec: 0 });
    app.run(1);
    x += 20;
  }

  const swept = app.meanDepth();
  assert.ok(swept < buried, `sweeping should remove snow (${Math.round(buried)} -> ${Math.round(swept)})`);
  assert.ok(app.snow().powder().length > 0, 'powder should fly while shovelling');
});

test('pausing hides the snow and clearing empties the drift', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.run(120);
  assert.ok(app.meanDepth() > 0);

  app.settings({ ...DEFAULTS, enabled: false });
  app.run(1);
  assert.equal(app.meanDepth(), 0, 'paused app holds no snow');
  assert.equal(app.snow().flakes().length, 0);

  app.settings(DEFAULTS);
  app.run(30);
  app.command('clear');
  app.run(120);
  assert.ok(app.meanDepth() < 1, 'clear should shovel everything away');
});

test('intensity changes how much snow is on screen', () => {
  const counts = {};
  for (const intensity of ['light', 'blizzard']) {
    const app = loadRenderer();
    app.settings({ ...DEFAULTS, intensity });
    app.run(10);
    counts[intensity] = app.snow().flakes().length;
  }
  assert.ok(
    counts.blizzard > counts.light * 2,
    `blizzard ${counts.blizzard} should out-snow light ${counts.light}`
  );
});
