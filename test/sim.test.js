'use strict';

/* Unit tests for the snow-field maths.  Run: npm test */

const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../renderer/snow-math.js');

function field(cols) {
  return {
    depth: new Float32Array(cols),
    noise: S.smoothNoise(cols, 42),
    room: new Float32Array(cols),
  };
}

test('smooth noise stays inside 0..1 and varies across the width', () => {
  const n = S.smoothNoise(400, 7);
  let min = 1;
  let max = 0;
  for (const v of n) {
    assert.ok(v >= 0 && v <= 1, `noise out of range: ${v}`);
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  assert.ok(max - min > 0.15, 'noise should not be flat');
});

test('growth raises the drift and never passes the cap', () => {
  const f = field(300);
  const cap = 90;
  for (let i = 0; i < 60 * 300; i++) S.growStep(f.depth, f.noise, f.room, 2, cap, 1 / 60);
  assert.ok(S.meanDepth(f.depth) > 50, 'drift should build up');
  for (const d of f.depth) assert.ok(d <= cap + 1e-3, `column ${d} exceeded cap ${cap}`);
});

test('a flat screen stays flat while it fills', () => {
  const f = field(200);
  for (let i = 0; i < 60 * 120; i++) {
    S.growStep(f.depth, f.noise, f.room, 0.6, 80, 1 / 60);
    S.slump(f.depth, 1.2, 1);
  }
  const crest = S.maxSlopeOf(f.depth);
  // slump relaxes 50% of the excess per pass, so it converges to the angle
  assert.ok(crest <= 1.21, `slope ${crest} should respect the talus angle`);
});

test('slump enforces the talus angle on a spike', () => {
  // a 60px pile needs ~50 columns to sit at 1.2px/column, so give it room
  const depth = new Float32Array(201);
  depth[100] = 60;
  S.slump(depth, 1.2, 120);
  assert.ok(S.maxSlopeOf(depth) <= 1.21, 'spike should have slumped out');
  assert.ok(S.meanDepth(depth) > 0, 'snow must be conserved, not deleted');
  const total = Array.from(depth).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 60) < 1e-3, 'slump conserves volume');
});

test('shovel bite scales with falloff, contact and pointer speed', () => {
  const centre = S.bite(1, 1, 800, 1);
  const edge = S.bite(0.2, 1, 800, 1);
  const highAbove = S.bite(1, 0.2, 800, 1);
  const slow = S.bite(1, 1, 200, 0.3);
  assert.ok(centre > edge, 'the middle of the brush digs more than the edge');
  assert.ok(centre > highAbove, 'brushing far above the snow digs less');
  assert.ok(centre > slow, 'a fast sweep digs more than a slow one');
  assert.equal(S.bite(0, 1, 800, 1), 0);
  assert.equal(S.bite(1, 0, 800, 1), 0);
});

test('shovelling a deep drift carves a trench where the pointer went', () => {
  const cols = 200;
  const depth = new Float32Array(cols).fill(120);
  const brushCol = 100;
  const falloff = (i) => Math.max(0, 1 - Math.abs(i - brushCol) / 12);

  // a fast sweep is on screen for a handful of frames, not one
  for (let frame = 0; frame < 6; frame++) {
    for (let i = 0; i < cols; i++) {
      const b = S.bite(falloff(i), 1, 900, 1);
      depth[i] = Math.max(0, depth[i] - b);
    }
  }

  assert.equal(depth[brushCol], 0, 'the column under the pointer is cleared');
  assert.ok(depth[brushCol + 20] === 120, 'snow far from the pointer is untouched');
  assert.ok(depth[brushCol + 8] < 120 && depth[brushCol + 8] > 0, 'the trench has sloped walls');
});

test('idle ramp: nothing during the grace period, full after growSeconds', () => {
  assert.equal(S.idleRamp(5, 20, 210, true), 0);
  assert.equal(S.idleRamp(20, 20, 210, true), 0);
  assert.ok(Math.abs(S.idleRamp(125, 20, 210, true) - 0.5) < 1e-6);
  assert.equal(S.idleRamp(1000, 20, 210, true), 1);
  assert.equal(S.idleRamp(1000, 20, 210, false), 0, 'disabled snow never ramps');
});

test('a full snow day buries the screen within four minutes', () => {
  const H = 1440;
  const cols = 400;
  const depth = new Float32Array(cols);
  const noise = S.smoothNoise(cols, 3);
  const room = new Float32Array(cols);
  const normalCap = S.normalCapFor(H);

  const dt = 1 / 60;
  for (let frame = 0; frame < 60 * 240; frame++) {
    const idle = S.idleRamp(20 + frame * dt, 20, 135, true);
    const cap = S.capFor(H, idle, normalCap);
    const grow = 0.55 * (1 + idle * 9);
    S.growStep(depth, noise, room, grow, cap, dt);
    S.slump(depth, 1.2, 2);
  }

  const mean = S.meanDepth(depth);
  assert.ok(mean > H * 0.5, `expected a buried screen, got ${Math.round(mean)}px of ${H}`);
  assert.ok(mean < H, 'the drift must not pass the bottom of the screen');
});

test('an active user keeps only a modest bank', () => {
  const H = 1440;
  const cols = 400;
  const depth = new Float32Array(cols);
  const noise = S.smoothNoise(cols, 5);
  const room = new Float32Array(cols);
  const normalCap = S.normalCapFor(H);
  const cap = S.capFor(H, 0, normalCap);

  for (let frame = 0; frame < 60 * 600; frame++) {
    S.growStep(depth, noise, room, 0.55, cap, 1 / 60);
    S.slump(depth, 1.2, 2);
  }
  const mean = S.meanDepth(depth);
  assert.ok(mean < H * 0.12, `drift ${Math.round(mean)}px should stay below the cap`);
  assert.ok(mean > 20, 'but there should still be snow on screen');
});

test('deposit never pushes a column past the bottom of the screen', () => {
  const depth = new Float32Array(10);
  depth[3] = 1439;
  const added = S.deposit(depth, 3, 50, 1440);
  assert.equal(added, 1);
  assert.equal(depth[3], 1440);
  assert.equal(S.deposit(depth, 3, 50, 1440), 0);
});

test('a shovelled trench keeps its walls, then settles once the snow relaxes', () => {
  const cols = 400;
  const depth = new Float32Array(cols).fill(150);
  const hold = new Float32Array(cols);

  // dig one column right down with the shovel (a 150px wall needs ~125 columns
  // of room on each side to reach the talus angle, so give the field that room)
  for (let i = 195; i < 205; i++) {
    depth[i] = 0;
    hold[i] = 1;
  }
  const before = S.maxSlopeOf(depth);
  assert.ok(before > 50, 'the trench starts steep');

  S.slump(depth, 1.2, 3, hold);
  assert.ok(S.maxSlopeOf(depth) === before, 'freshly dug walls must not collapse');
  assert.equal(depth[200], 0, 'the trench floor stays dug');

  // once the hold has faded the same walls relax (diffusion needs many passes)
  hold.fill(0);
  S.slump(depth, 1.2, 400, hold);
  const mid = S.maxSlopeOf(depth);
  assert.ok(mid < before, `walls should be giving way (${mid.toFixed(1)} < ${before.toFixed(1)})`);
  S.slump(depth, 1.2, 20000, hold);
  assert.ok(S.maxSlopeOf(depth) < 1.21, 'old walls slump to the talus angle');
});

test('the brush only reaches a little way above the snow', () => {
  // inside the drift: full strength at any depth
  assert.equal(S.inSnowFactor(1000, 900, 27), 1);
  assert.equal(S.inSnowFactor(900, 900, 27), 1);
  // just above it: weaker, and gone after the reach
  assert.ok(S.inSnowFactor(890, 900, 27) > 0.5);
  assert.equal(S.inSnowFactor(860, 900, 27), 0, '3 cm away must not dig');
  assert.equal(S.inSnowFactor(500, 900, 27), 0);
});

test('a window top is only brushed at the edge line', () => {
  assert.equal(S.aboveFactor(300, 300, 24), 1);
  assert.equal(S.aboveFactor(276, 300, 24), 0);
  assert.equal(S.aboveFactor(140, 300, 24), 0, 'brushing the middle of the window does nothing');
  assert.ok(S.aboveFactor(292, 300, 24) > 0.5);
});
