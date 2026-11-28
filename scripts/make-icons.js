'use strict';

/**
 * Generates every icon the app needs, with no native deps:
 *   assets/trayTemplate.png  22x22 black snowflake (macOS menu bar, auto inverts)
 *   assets/trayTemplate@2x.png 44x44
 *   assets/tray.png          32x32 white snowflake (Windows / Linux tray)
 *   build/icon.png           1024x1024 app icon for electron-builder
 *
 * Run: npm run icons
 */

const fs = require('fs');
const path = require('path');
const { encodePNG, put } = require('./png.js');

/* ------------------------------------------------------------------- shapes */

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const len2 = vx * vx + vy * vy || 1;
  let t = (wx * vx + wy * vy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = wx - vx * t;
  const dy = wy - vy * t;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Signed-ish distance to a 6-arm snowflake, in the same units as x/y. */
function snowflakeDistance(x, y, radius, thickness) {
  const seg = (ax, ay, bx, by, t) => segDist(x, y, ax, ay, bx, by) - t;
  let best = Infinity;

  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 - Math.PI / 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    // main arm
    best = Math.min(best, seg(0, 0, ca * radius, sa * radius, thickness));

    // one clean V pair per arm
    const branches = [[0.6, 0.26, thickness * 0.5]];
    for (const [at, len, t] of branches) {
      const bx = ca * radius * at;
      const by = sa * radius * at;
      for (const sign of [1, -1]) {
        const ba = a + sign * 1.0; // ~47 degrees
        best = Math.min(
          best,
          seg(bx, by, bx + Math.cos(ba) * radius * len, by + Math.sin(ba) * radius * len, t)
        );
      }
    }
  }
  return best;
}

function roundedRectDistance(x, y, w, h, r) {
  const dx = Math.abs(x) - (w / 2 - r);
  const dy = Math.abs(y) - (h / 2 - r);
  const ax = Math.max(dx, 0);
  const ay = Math.max(dy, 0);
  const outside = Math.sqrt(ax * ax + ay * ay);
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

/* --------------------------------------------------------------- generators */

function makeTray(size, color) {
  const rgba = Buffer.alloc(size * size * 4);
  const c = size / 2;
  const winW = size * 0.84;
  const winH = size * 0.74;
  const winR = size * 0.14;
  const paneW = size * 0.56;
  const starR = size * 0.175;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5 - c;
      const py = y + 0.5 - c;
      const outer = roundedRectDistance(px, py, winW, winH, winR);
      const paneBot = winH * 0.5 - size * 0.11;
      const waveY = -winH * 0.5 + size * 0.27 + Math.sin((px / (paneW * 0.5)) * 2.2) * (size * 0.045);
      const pane = Math.max(waveY - py, py - paneBot, Math.abs(px) - paneW * 0.5);

      // 4-point star inside pane
      const sy = py - (waveY + paneBot) * 0.52;
      const sx = Math.abs(px);
      const syAbs = Math.abs(sy);
      const starD = (Math.pow(sx / starR, 0.6) + Math.pow(syAbs / starR, 0.6) - 1) * (starR * 0.45);

      const frameAlpha = Math.max(0, Math.min(1, 0.5 - outer)) * Math.max(0, Math.min(1, 0.5 + pane));
      const starAlpha = Math.max(0, Math.min(1, 0.5 - starD));
      const alpha = Math.max(frameAlpha, starAlpha);
      const i = (y * size + x) * 4;
      put(rgba, i, color[0], color[1], color[2], alpha * 255);
    }
  }
  return encodePNG(size, size, rgba);
}

function makeAppIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const c = size / 2;
  const box = size * 0.92;
  const radius = size * 0.22;
  const winW = size * 0.60;
  const winH = size * 0.48;
  const winY = size * 0.04;
  const flakeRadius = size * 0.135;
  const thickness = Math.max(1.2, size * 0.019);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5 - c;
      const py = y + 0.5 - c;
      const bg = roundedRectDistance(px, py, box, box, radius);
      const bgA = Math.max(0, Math.min(1, 0.5 - bg));
      if (bgA <= 0) continue;

      // Deep winter navy gradient (#19345e -> #0b1528)
      const t = Math.max(0, Math.min(1, (y - size * 0.04) / (size * 0.92)));
      let r = 25 - 14 * t;
      let g = 52 - 31 * t;
      let b = 94 - 54 * t;

      // Subtle inner rim highlight
      const rim = Math.max(0, Math.min(1, 1 - Math.abs(bg + size * 0.012) / (size * 0.012))) * 0.14;
      r += 255 * rim;
      g += 255 * rim;
      b += 255 * rim;

      // Inner window frame
      const winD = roundedRectDistance(px, py - winY, winW, winH, size * 0.09);
      const winFill = Math.max(0, Math.min(1, 0.5 - winD));
      const winBorder = Math.max(0, Math.min(1, 1 - Math.abs(winD) / (size * 0.018))) * 0.55;
      if (winFill > 0) {
        r = r * (1 - winFill * 0.55) + 12 * (winFill * 0.55);
        g = g * (1 - winFill * 0.55) + 25 * (winFill * 0.55);
        b = b * (1 - winFill * 0.55) + 48 * (winFill * 0.55);
      }
      if (winBorder > 0) {
        r = r * (1 - winBorder) + 109 * winBorder;
        g = g * (1 - winBorder) + 179 * winBorder;
        b = b * (1 - winBorder) + 255 * winBorder;
      }

      // Sculpted snow cap with rounded ends draped along the top edge of the window
      const capHalfW = winW * 0.55;
      if (Math.abs(px) < capHalfW) {
        const u = px / capHalfW;
        const endRound = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, Math.abs(u) - 0.84) / 0.16, 2)));
        const midY = winY - winH * 0.5 - size * 0.004;
        const halfThickTop =
          (size * 0.052 - Math.sin(u * 2.4) * size * 0.012 - u * u * size * 0.02) * endRound;
        const halfThickBot =
          (size * 0.052 + Math.cos(u * 5.2) * size * 0.024 + Math.sin(u * 9.0) * size * 0.014) * endRound;
        const topWave = midY - Math.max(0, halfThickTop);
        const botWave = midY + Math.max(0, halfThickBot);
        const capD = Math.max(topWave - py, py - botWave, Math.abs(px) - capHalfW);
        const capA = Math.max(0, Math.min(1, 0.5 - capD / (size * 0.008)));
        if (capA > 0) {
          const shade = Math.max(0, Math.min(1, (py - topWave) / Math.max(1, botWave - topWave)));
          const cr = 255 - 52 * shade;
          const cg = 255 - 24 * shade;
          const cb = 255;
          r = r * (1 - capA) + cr * capA;
          g = g * (1 - capA) + cg * capA;
          b = b * (1 - capA) + cb * capA;
        }
      }

      // Crisp 6-arm snow crystal inside the window
      const cyCrystal = winY + size * 0.085;
      const fd = snowflakeDistance(px, py - cyCrystal, flakeRadius, thickness);
      const flakeA = Math.max(0, Math.min(1, 0.5 - fd));
      if (flakeA > 0) {
        r = r * (1 - flakeA) + 236 * flakeA;
        g = g * (1 - flakeA) + 247 * flakeA;
        b = b * (1 - flakeA) + 255 * flakeA;
      }

      const i = (y * size + x) * 4;
      put(rgba, i, r, g, b, bgA * 255);
    }
  }
  return encodePNG(size, size, rgba);
}

/* -------------------------------------------------------------------- write */

const root = path.join(__dirname, '..');
const assets = path.join(root, 'assets');
const build = path.join(root, 'build');
fs.mkdirSync(assets, { recursive: true });
fs.mkdirSync(build, { recursive: true });

const black = [0, 0, 0];
const white = [255, 255, 255];

fs.writeFileSync(path.join(assets, 'trayTemplate.png'), makeTray(22, black));
fs.writeFileSync(path.join(assets, 'trayTemplate@2x.png'), makeTray(44, black));
fs.writeFileSync(path.join(assets, 'tray.png'), makeTray(32, white));
const brandAppIcon = path.join(assets, 'brand', 'snowscreen-symbol-app-icon-1024.png');
if (fs.existsSync(brandAppIcon)) {
  fs.copyFileSync(brandAppIcon, path.join(build, 'icon.png'));
} else {
  fs.writeFileSync(path.join(build, 'icon.png'), makeAppIcon(1024));
}

console.log('icons written to assets/ and build/icon.png');
