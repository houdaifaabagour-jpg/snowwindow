'use strict';

/**
 * Offline preview of the drift: runs the real heightmap maths (the same
 * renderer/snow-math.js the app uses) for a few simulated minutes and paints
 * the result to a PNG, so the shape can be checked without a display.
 *
 *   node scripts/preview-drift.js [out.png]
 */

const fs = require('fs');
const path = require('path');
const S = require('../renderer/snow-math.js');
const { encodePNG, put } = require('./png.js');

const out = process.argv[2] || '/tmp/drift.png';
const W = 1200;
const H = 720;
const COL_W = 6;
const cols = Math.ceil(W / COL_W);
const dt = 1 / 60;

/* 1. build the drift exactly like the app does */
const depth = new Float32Array(cols);
const noise = S.smoothNoise(cols, 11);
const room = new Float32Array(cols);
const normalCap = S.normalCapFor(H);

for (let frame = 0; frame < 60 * 240; frame++) {
  const idle = S.idleRamp(20 + frame * dt, 20, 135, true);
  const cap = S.capFor(H, idle, normalCap);
  S.growStep(depth, noise, room, 0.55 * (1 + idle * 9), cap, dt);
  S.slump(depth, 1.2, 2);
}

/* 2. shovel a trench through it, like a mouse sweeping across the middle */
const brush = Math.floor(cols * 0.45);
const hold = new Float32Array(cols);
for (let pass = 0; pass < 8; pass++) {
  for (let i = 0; i < cols; i++) {
    const falloff = Math.max(0, 1 - Math.abs(i - brush) / 14);
    const vertical = S.verticalFactor(H - depth[i] + 4, H - depth[i], 46);
    const removed = Math.min(depth[i], S.bite(falloff, vertical, 900, 1));
    depth[i] -= removed;
    if (removed > 0) hold[i] = 1;
  }
}
S.slump(depth, 1.2, 3, hold);

/* 3. paint it */
const px = Buffer.alloc(W * H * 4);
const surfaceY = (i) => H - depth[Math.min(cols - 1, Math.max(0, i))];

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = (x / COL_W) | 0;
    const surface = surfaceY(i);
    const bg = [26, 34, 48];
    const snowTop = [255, 255, 255];
    const snowBottom = [214, 230, 251];
    const j = (y * W + x) * 4;

    if (y >= surface) {
      const t = Math.min(1, Math.max(0, (y - surface) / Math.max(1, H - surface)));
      put(
        px,
        j,
        snowTop[0] + (snowBottom[0] - snowTop[0]) * t,
        snowTop[1] + (snowBottom[1] - snowTop[1]) * t,
        snowTop[2] + (snowBottom[2] - snowTop[2]) * t,
        255
      );
    } else if (y >= surface - 2) {
      // crest line, as the app strokes it
      put(px, j, 150, 180, 225, 255);
    } else {
      const shade = 1 - Math.min(0.25, (surface - y) / (H * 1.6));
      put(px, j, bg[0] * shade, bg[1] * shade, bg[2] * shade, 255);
    }
  }
}

fs.writeFileSync(out, encodePNG(W, H, px));
const mean = S.meanDepth(depth);
console.log(
  `wrote ${out}  meanDepth=${mean.toFixed(1)}px  maxSlope=${S.maxSlopeOf(depth).toFixed(2)}px/col`
);
