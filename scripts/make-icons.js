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
const zlib = require('zlib');

/* --------------------------------------------------------------------- png */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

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

// Buffer writes wrap at 256, so every channel must be clamped first.
function put(buf, i, r, g, b, a) {
  buf[i] = Math.max(0, Math.min(255, Math.round(r)));
  buf[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
  buf[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
  buf[i + 3] = Math.max(0, Math.min(255, Math.round(a)));
}

/* --------------------------------------------------------------- generators */

function makeTray(size, color) {
  const rgba = Buffer.alloc(size * size * 4);
  const c = size / 2;
  const radius = size * 0.40;
  const thickness = Math.max(0.55, size * 0.038);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5 - c;
      const py = y + 0.5 - c;
      const d = snowflakeDistance(px, py, radius, thickness);
      const alpha = Math.max(0, Math.min(1, 0.5 - d));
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
  const flakeRadius = size * 0.27;
  const thickness = size * 0.026;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5 - c;
      const py = y + 0.5 - c;
      const bg = roundedRectDistance(px, py, box, box, radius);
      const bgA = Math.max(0, Math.min(1, 0.5 - bg));

      // night-sky gradient, slightly lit from the top
      const t = Math.max(0, Math.min(1, (y - size * 0.04) / (size * 0.92)));
      const r = Math.round(24 + (94 - 24) * (1 - t) * 0.55);
      const g = Math.round(56 + (140 - 56) * (1 - t) * 0.55);
      const b = Math.round(112 + (210 - 112) * (1 - t) * 0.55);

      const fd = snowflakeDistance(px, py, flakeRadius, thickness);
      const flakeA = Math.max(0, Math.min(1, 0.5 - fd));
      const glow =
        Math.max(0, Math.min(1, 1 - Math.sqrt(px * px + py * py) / (size * 0.5))) * 0.14;

      const i = (y * size + x) * 4;
      // snow white over the gradient
      const whiteMix = flakeA;
      put(
        rgba,
        i,
        r * (1 - whiteMix) + 255 * whiteMix,
        g * (1 - whiteMix) + 255 * whiteMix,
        b * (1 - whiteMix) + 255 * whiteMix + glow * 40,
        bgA * 255
      );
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
fs.writeFileSync(path.join(build, 'icon.png'), makeAppIcon(1024));

console.log('icons written to assets/ and build/icon.png');
