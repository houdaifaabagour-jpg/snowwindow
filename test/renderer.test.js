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
  const bridge = { onSettings: null, onTick: null, onCommand: null, onWindows: null, onDisplay: null };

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
      onWindows: (cb) => {
        bridge.onWindows = cb;
      },
      onDisplay: (cb) => {
        bridge.onDisplay = cb;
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
    windows: (list) => bridge.onWindows(list),
    display: (info) => bridge.onDisplay(info),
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
  windowSnow: true,
  idleDelaySec: 20,
  growSeconds: 210,
};

const WINDOW = { id: 7, z: 0, x: 120, y: 300, w: 700, h: 500 };

function ledgePeak(app, id) {
  const ledge = app.snow().ledges().get(id);
  if (!ledge) return 0;
  let peak = 0;
  for (let i = 0; i < ledge.depth.length; i++) peak = Math.max(peak, ledge.depth[i]);
  return peak;
}

function ledgeVolume(app, id) {
  const ledge = app.snow().ledges().get(id);
  if (!ledge) return 0;
  let total = 0;
  for (let i = 0; i < ledge.depth.length; i++) total += ledge.depth[i];
  return total;
}

/** Snow in a stretch of a window top, in columns [from, to]. */
function ledgeSumOver(app, id, from, to) {
  const ledge = app.snow().ledges().get(id);
  if (!ledge) return 0;
  let total = 0;
  const end = Math.min(to, ledge.depth.length - 1);
  for (let i = Math.max(0, from); i <= end; i++) total += ledge.depth[i];
  return total;
}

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
  // thaw off: otherwise coming back melts the drift and hides what the shovel does
  app.settings({ ...DEFAULTS, thawOnReturn: false });

  // five minutes away at 60 fps, with the pointer parked off-screen
  for (let i = 0; i < 60 * 300; i++) {
    if (i % 2 === 0) app.tick({ x: -500, y: -500, inside: false, idleSec: 20 + i / 60 });
    app.run(1);
  }

  const buried = app.meanDepth();
  assert.ok(buried > 900 * 0.5, `expected a buried screen, got ${Math.round(buried)}px`);

  // come back and sweep across the middle of the drift, on its surface
  const centreCol = Math.floor(app.snow().depth().length / 2);
  const y = 900 - app.snow().surface(centreCol) + 4;
  let x = 500;
  for (let i = 0; i < 60; i++) {
    app.tick({ x, y, inside: true, idleSec: 0 });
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

test('snow settles on a window top and never gets deeper than the cap', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.tick({ x: -500, y: -500, inside: false, idleSec: 0 });
  app.windows([WINDOW]);

  app.run(60 * 6);
  const early = ledgePeak(app, WINDOW.id);
  assert.ok(early > 0.5, `snow should be collecting on the window top (got ${early})`);

  app.run(60 * 30);
  const late = ledgePeak(app, WINDOW.id);
  assert.ok(late <= 15.001, `a window top holds at most 15px, got ${late}`);
  assert.ok(late >= early, 'it keeps filling while snow falls');
});

test('a window moved gently carries its snow, a jolt sheds it', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.tick({ x: -500, y: -500, inside: false, idleSec: 0 });
  app.windows([WINDOW]);
  app.run(60 * 6);

  const before = ledgePeak(app, WINDOW.id);
  assert.ok(before > 0.5);

  // 4px in one frame is a gentle drag: the snow rides along
  app.run(1);
  app.windows([{ ...WINDOW, x: WINDOW.x + 4, y: WINDOW.y + 2 }]);
  assert.ok(ledgePeak(app, WINDOW.id) >= before * 0.99, 'gentle moves keep the snow');

  // 400px in one frame is a jolt: it all comes off
  app.run(1);
  app.windows([{ ...WINDOW, x: WINDOW.x + 404, y: WINDOW.y + 402 }]);
  assert.equal(ledgePeak(app, WINDOW.id), 0, 'the snow slides off a jolted window');
  assert.ok(app.snow().powder().length > 0, 'it falls as powder');
});

test('closing a window drops its snow, disabling window snow clears them all', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.tick({ x: -500, y: -500, inside: false, idleSec: 0 });
  app.windows([WINDOW, { ...WINDOW, id: 9, x: 900, y: 200 }]);
  app.run(60 * 6);
  assert.equal(app.snow().ledges().size, 2);

  app.windows([WINDOW]); // the second window closes
  assert.equal(app.snow().ledges().size, 1, 'a closed window is gone');
  assert.ok(
    app.snow().powder().length > 20,
    `its snow comes down as an avalanche, not a puff (${app.snow().powder().length} lumps)`
  );

  app.settings({ ...DEFAULTS, windowSnow: false });
  assert.equal(app.snow().ledges().size, 0, 'turning it off clears the ledges');
});

test('window tops are ignored when window snow is off', () => {
  const app = loadRenderer();
  app.settings({ ...DEFAULTS, windowSnow: false });
  app.tick({ x: -500, y: -500, inside: false, idleSec: 0 });
  app.windows([WINDOW]);
  app.run(60 * 5);
  assert.equal(app.snow().ledges().size, 0);
  assert.equal(ledgePeak(app, WINDOW.id), 0);
});

test('only the window in front keeps its snow, the covered one is left bare', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.tick({ x: -500, y: -500, inside: false, idleSec: 0 });

  const front = { id: 1, z: 0, x: 0, y: 200, w: 1200, h: 700 };
  const back = { id: 2, z: 1, x: 100, y: 300, w: 900, h: 500 };
  app.windows([front, back]);
  app.run(60 * 8);

  const ledges = app.snow().ledges();
  assert.equal(ledges.get(2).visible, false, 'the covered window is not drawn');
  assert.equal(ledgePeak(app, 2), 0, 'and nothing lands on it');
  assert.ok(ledgeVolume(app, 1) > 10, 'the front window collects the snow');

  // a small window in front of everything hides only the stretch it covers
  const small = { id: 3, z: -1, x: 400, y: 100, w: 400, h: 600 };
  app.windows([small, front, back]);
  const upper = app.snow().ledges().get(1);
  assert.equal(upper.visible, true, 'its edge still sticks out either side');
  const colAt = (x) => Math.floor((x - upper.x1) / 6);
  assert.equal(upper.covered[colAt(600)], 1, 'the middle is behind the small window');
  assert.equal(upper.covered[colAt(150)], 0, 'the left end is still exposed');

  // ...and nothing lands on the hidden stretch
  const hiddenBefore = ledgeSumOver(app, 1, colAt(450), colAt(750));
  const exposedBefore = ledgeSumOver(app, 1, 0, colAt(390));
  app.run(60 * 4);
  assert.equal(
    ledgeSumOver(app, 1, colAt(450), colAt(750)),
    hiddenBefore,
    'no new snow lands where the window is covered'
  );
  assert.ok(
    ledgeSumOver(app, 1, 0, colAt(390)) > exposedBefore,
    'the exposed part keeps filling'
  );
});

test('sweeping along a window top shovels the snow off it', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.tick({ x: 0, y: 0, inside: true, idleSec: 0 });
  app.windows([WINDOW]);
  app.run(60 * 8);

  const before = ledgeVolume(app, WINDOW.id);
  assert.ok(before > 10, 'there is snow to clear');

  let x = WINDOW.x + 20;
  for (let i = 0; i < 40; i++) {
    app.tick({ x, y: WINDOW.y, inside: true, idleSec: 0 });
    app.run(1);
    x += 24;
  }

  // a little snow falls back on it during the sweep, so compare the whole cap
  const after = ledgeVolume(app, WINDOW.id);
  assert.ok(
    after < before * 0.4,
    `the cap should be shovelled away (${before.toFixed(0)} -> ${after.toFixed(0)})`
  );
  assert.ok(app.snow().powder().length > 0, 'brushing it throws powder');
});

test('brushing well below a window top leaves its snow alone', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.tick({ x: 0, y: 0, inside: true, idleSec: 0 });
  app.windows([WINDOW]);
  app.run(60 * 8);

  const before = ledgePeak(app, WINDOW.id);
  let x = WINDOW.x + 20;
  for (let i = 0; i < 30; i++) {
    app.tick({ x, y: WINDOW.y + 400, inside: true, idleSec: 0 });
    app.run(1);
    x += 20;
  }

  assert.ok(
    ledgePeak(app, WINDOW.id) >= before * 0.95,
    'the brush has to be at the cap, not in the middle of the window'
  );
});

test('snow knocked off a high window lands on the one below', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.tick({ x: 0, y: 0, inside: true, idleSec: 0 });

  const top = { id: 11, z: 0, x: 100, y: 200, w: 700, h: 300 };
  const below = { id: 12, z: 1, x: 100, y: 600, w: 700, h: 300 };
  app.windows([top, below]);
  app.run(60 * 8);

  // sweep the top window clean
  let x = top.x + 20;
  for (let i = 0; i < 40; i++) {
    app.tick({ x, y: top.y, inside: true, idleSec: 0 });
    app.run(1);
    x += 24;
  }
  // let the powder fall onto the window underneath
  app.run(60 * 3);

  const belowPeak = ledgePeak(app, below.id);
  assert.ok(belowPeak > 0.5, `the lower window should catch some of it (got ${belowPeak})`);
});

test('a window pinned under the menu bar never collects snow', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.display({ topInset: 25 }); // macOS menu bar

  // y=33 is the ordinary "maximized but not full screen" position: its top edge
  // is 8px under the bar, so a drift there would climb over the clock.
  app.windows([{ id: 21, z: 0, x: 0, y: 33, w: 1200, h: 800 }]);
  app.run(60 * 6);

  assert.equal(app.snow().ledges().size, 0, 'no ledge at all in the system strip');
});

test('a window with room below the bar caps out under it', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.display({ topInset: 25 });
  app.windows([{ id: 22, z: 0, x: 100, y: 60, w: 900, h: 600 }]);
  app.run(60 * 20);

  const ledge = app.snow().ledges().get(22);
  assert.ok(ledge, 'it has room, so it collects snow');
  assert.ok(ledge.maxHeight <= 15);
  assert.ok(ledge.y - ledge.maxHeight >= 25, 'the cap can never reach the menu bar');
  assert.ok(ledgePeak(app, 22) <= ledge.maxHeight + 1e-6);
});

test('on Windows there is no menu bar, so a top-aligned floating window still gets snow', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.display({ topInset: 0 });
  app.windows([{ id: 23, z: 0, x: 0, y: 33, w: 1200, h: 400 }]);
  app.run(60 * 6);

  assert.equal(app.snow().ledges().size, 1);
});

test('a window that fills the screen height never collects snow at the top', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.display({ topInset: 25 });

  // the normal maximized app: pinned under the menu bar, nearly full height
  app.windows([{ id: 31, z: 0, x: 0, y: 33, w: 1200, h: 900 * 0.95 }]);
  app.run(60 * 6);
  assert.equal(app.snow().ledges().size, 0, 'nothing settles on a full-height window');

  // the same full-height window pulled well down the screen does collect
  app.windows([{ id: 32, z: 0, x: 0, y: 200, w: 1200, h: 900 * 0.8 }]);
  app.run(60 * 6);
  assert.equal(app.snow().ledges().size, 1, 'room below the bar is what matters');
});

test('a short window near the top still gets a cap, one hugging the bar does not', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.display({ topInset: 25 });

  // 13px under the bar: too close, nothing settles (this is the band that used
  // to show up over the clock)
  app.windows([{ id: 33, z: 0, x: 100, y: 40, w: 900, h: 300 }]);
  app.run(60 * 4);
  assert.equal(app.snow().ledges().size, 0, 'too close to the menu bar');

  // a little lower, with room to sit
  app.windows([{ id: 34, z: 0, x: 100, y: 80, w: 900, h: 300 }]);
  app.run(60 * 4);
  const ledge = app.snow().ledges().get(34);
  assert.ok(ledge, 'it has room, so it collects');
  assert.equal(ledge.maxHeight, 15);
  assert.ok(ledge.y - ledge.maxHeight > 25, 'and it never reaches the menu bar');
});

test('moving the pointer away from the snow stops the shovelling', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.tick({ x: -500, y: -500, inside: false, idleSec: 0 });
  app.run(60 * 60); // a minute of snow gives a drift to aim at

  const before = app.meanDepth();
  const centreCol = Math.floor(app.snow().depth().length / 2);
  const surfaceY = 900 - app.snow().surface(centreCol);

  // sweeping 70px (about 1.5 cm) above the snow must not touch it
  let x = 500;
  for (let i = 0; i < 40; i++) {
    app.tick({ x, y: surfaceY - 70, inside: true, idleSec: 0 });
    app.run(1);
    x += 20;
  }
  assert.ok(
    app.meanDepth() > before * 0.97,
    `snow 70px away must stay put (${before.toFixed(1)} -> ${app.meanDepth().toFixed(1)})`
  );

  // touching it does dig
  x = 500;
  for (let i = 0; i < 40; i++) {
    app.tick({ x, y: surfaceY + 4, inside: true, idleSec: 0 });
    app.run(1);
    x += 20;
  }
  assert.ok(app.meanDepth() < before * 0.9, 'and it shovels where it is touched');
});

test('the drift runs down into the screen corners instead of a straight cut', () => {
  const app = loadRenderer();
  app.settings(DEFAULTS);
  app.tick({ x: -500, y: -500, inside: false, idleSec: 0 });
  app.run(60 * 90); // let a real drift build

  const surface = app.snow().surface;
  const depth = app.snow().depth();
  const centre = Math.floor(depth.length / 2);

  assert.ok(surface(0) < 2, `the very edge holds no snow (${surface(0).toFixed(2)})`);
  assert.ok(surface(4) < surface(centre) * 0.6, 'and it ramps up from there');
  assert.ok(surface(centre) > 20, 'the middle keeps its drift');
  assert.ok(surface(20) > surface(8), 'the ramp is monotonic going inward');
});

test('waterfall cursor mode melts window snow and bottom drift beneath the cursor', () => {
  const app = loadRenderer();
  app.settings({ ...DEFAULTS, waterfallMode: false });
  app.windows([{ id: 'w1', x: 520, y: 420, w: 360, h: 300, z: 0 }]);
  app.tick({ x: -500, y: -500, inside: false, idleSec: 240 });
  app.run(60 * 25);

  const ledgeBefore = ledgePeak(app, 'w1');
  const driftBefore = app.snow().depth()[Math.floor(700 / 6)];
  assert.ok(ledgeBefore > 3, `window should collect snow before waterfall (${ledgeBefore})`);
  assert.ok(driftBefore > 20, `drift should build before waterfall (${driftBefore})`);

  // Turn on waterfall mode and hold cursor high above both window & drift
  app.settings({ ...DEFAULTS, waterfallMode: true, waterfallWidth: 120, waterfallPower: 3.5 });
  app.tick({ x: 700, y: 120, inside: true, idleSec: 0 });
  app.run(90);

  const ledgeAfter = ledgePeak(app, 'w1');
  const driftAfter = app.snow().depth()[Math.floor(700 / 6)];
  assert.ok(ledgeAfter < ledgeBefore * 0.25, `waterfall melts window snow (${ledgeBefore.toFixed(1)} -> ${ledgeAfter.toFixed(1)})`);
  assert.ok(driftAfter < driftBefore * 0.4, `waterfall washes away bottom drift (${driftBefore.toFixed(1)} -> ${driftAfter.toFixed(1)})`);
});
