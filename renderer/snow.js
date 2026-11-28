'use strict';

/* SnowScreen renderer — the whole simulation lives here.
 *
 * Model:
 *   - a heightmap (one float per 6 CSS px column) holds the settled snow
 *   - flakes fall, land on the heightmap surface and add a little to it
 *   - while the machine is idle the heightmap keeps growing (snow day)
 *   - moving the pointer shovels: it removes snow under the cursor and
 *     throws powder, so brushing through a deep drift carves a trench
 *
 * The pure maths (growth, talus slump, shovel bite, idle ramp) lives in
 * snow-math.js so it can be unit tested outside a browser.
 */

const S = window.SnowMath;

const canvas = document.getElementById('snow');
const ctx = canvas.getContext('2d', { alpha: true });

const COL_W = 6; // heightmap cell width in CSS px
const MAX_POWDER = 600;
const MAX_FLAKES = 2800;
const TALUS = 1.2; // max snow height change between neighbouring columns

const DEFAULTS = {
  enabled: true,
  intensity: 'medium',
  fallSpeed: 1,
  snowDay: true,
  thawOnReturn: true,
  melt: false,
  windowSnow: true,
  foregroundOnly: false,
  windowAmount: 100,
  iconSnow: true,
  iconCoverage: 18,
  iconAmount: 40,
  driftAmount: 75,
  atmosphereEnabled: true,
  atmosphereSpeed: 0.55,
  plowAutoClear: true,
  plowThreshold: 65,
  windowSnowmen: true,
  idleSigns: true,
  freezeIntensity: 70,
  particlesEnabled: true,
  particlePhysics: 'floaty',
  waterfallMode: false,
  waterfallWidth: 90,
  waterfallPower: 2.5,
  waterfallStyle: 'aqua',
  idleDelaySec: 20,
  growSeconds: 210,
};
const INTENSITY_MUL = { light: 0.5, medium: 1, blizzard: 1.9 };

let settings = { ...DEFAULTS };
let intensityMul = 1;
let speedMul = 1;

let W = 1;
let H = 1;
let dpr = 1;
let cols = 0;
let depth = new Float32Array(1);
let smoothDepth = new Float32Array(1);
let noise = new Float32Array(1);
let room = new Float32Array(1);
// 0..1 per column: freshly shovelled snow that keeps its shape while it settles
let hold = new Float32Array(1);

let sprites = [];
let flakes = [];
let powder = [];
let shards = [];
let sparkles = [];
const MAX_SHARDS = 220;
let driftGradient = null;
let driftWhiteGradient = null;

// Snow that settles on the top edge of other apps' windows and desktop icons.
const LEDGE_MAX = 15; // px a window top can hold
const ICON_LEDGE_MAX = 7; // px a desktop icon can hold (kept subtle)
const LEDGE_SHED_SPEED = 800; // px/s: faster than this and it slides off
const LEDGE_HEADROOM = 26; // px of clear space needed above a window edge
const LEDGE_FULL_HEIGHT_ROOM = 40; // ...and a lot more for a full-height window
let ledges = new Map();
let windowSnowOn = true;
let windowRects = []; // the latest window list, front-to-back
let topInset = 0; // the system strip at the top (menu bar): never snowed on
let edgeReach = 96; // how far in from the screen edge the drift rounds off

let timeSec = 0;
let lastFrame = 0;
let idleSec = 0;
let idleFactor = 0;
let frostLevel = 0;
let hadSnowDay = false;
let thawBoost = 0;
let clearSpeed = 0;
let demoStarted = false;

const pointer = {
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  inside: false,
  last: 0,
};

/* ------------------------------------------------------------------ layout */

function resize() {
  const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.max(1, window.innerWidth);
  H = Math.max(1, window.innerHeight);
  dpr = nextDpr;

  canvas.width = Math.floor(W * dpr);
  canvas.height = Math.floor(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const n = Math.max(8, Math.ceil(W / COL_W));
  if (n !== cols) {
    const prev = depth;
    const prevNoise = noise;
    const prevCols = cols;
    depth = new Float32Array(n);
    smoothDepth = new Float32Array(n);
    room = new Float32Array(n);
    hold = new Float32Array(n);
    noise = S.smoothNoise(n, Math.random() * 1000);
    for (let i = 0; i < n; i++) {
      if (prevCols > 0) {
        const s = Math.min(prevCols - 1, Math.floor((i * prevCols) / n));
        depth[i] = prev[s] || 0;
        if (prevNoise[s] != null) noise[i] = (noise[i] + prevNoise[s]) / 2;
      }
    }
    cols = n;
    S.slump(depth, TALUS, 20);
  }

  edgeReach = Math.min(520, Math.max(200, W * 0.18)); // how far the corners round
  rebuildGradient();
  buildSparkles();
  seedFlakes();
}

function rebuildGradient() {
  driftGradient = ctx.createLinearGradient(0, H * 0.5, 0, H);
  driftGradient.addColorStop(0, 'rgba(214,239,254,0.99)');
  driftGradient.addColorStop(0.55, 'rgba(176,219,246,1)');
  driftGradient.addColorStop(1, 'rgba(146,198,238,1)');

  driftWhiteGradient = ctx.createLinearGradient(0, H * 0.45, 0, H);
  driftWhiteGradient.addColorStop(0, 'rgba(255,255,255,1)');
  driftWhiteGradient.addColorStop(1, 'rgba(244,250,255,0.98)');
}

function buildSparkles() {
  sparkles = [];
  const count = Math.round((W / 22) * 5);
  for (let i = 0; i < count; i++) {
    let seed = (i * 2654435761) >>> 0;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    sparkles.push({
      col: Math.floor(rnd() * Math.max(1, cols)),
      drop: 0.06 + rnd() * 0.82,
      r: 0.4 + rnd() * 1.0,
      phase: rnd() * Math.PI * 2,
      speed: 0.4 + rnd() * 1.4,
    });
  }
}

/* ------------------------------------------------------------------ sprites */

function makeSprite(radius) {
  const size = Math.ceil(radius * 4);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const mid = size / 2;
  const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.96)');
  // a cool rim, so a flake is still visible over a white window (and reads as a
  // soft shadow over a dark one)
  grad.addColorStop(0.7, 'rgba(188,208,238,0.55)');
  grad.addColorStop(0.88, 'rgba(108,142,196,0.22)');
  grad.addColorStop(1, 'rgba(108,142,196,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(mid, mid, mid, 0, Math.PI * 2);
  g.fill();
  return { canvas: c, size };
}

function buildSprites() {
  sprites = [1.0, 1.5, 2.1, 3.0].map((r) => makeSprite(r));
}

/* ------------------------------------------------------------------ flakes */

function targetFlakeCount() {
  const area = W * H;
  const base = (area / 4200) * intensityMul;
  const awayBoost = 1 + idleFactor * 2.4;
  return Math.round(Math.min(MAX_FLAKES, Math.max(120, base * awayBoost)));
}

function makeFlake(anywhere) {
  const f = {
    x: Math.random() * (W + 120) - 60,
    y: anywhere ? Math.random() * H : -10 - Math.random() * H * 0.5,
    tier: 0,
    r: 1,
    vy: 0,
    swayAmp: 0,
    swayFreq: 0,
    phase: 0,
    alpha: 0,
    drag: 0,
  };
  respawnFlake(f, false);
  if (anywhere) f.y = Math.random() * H;
  return f;
}

function respawnFlake(f, fromTop = true) {
  const roll = Math.random();
  f.tier = roll < 0.55 ? 0 : roll < 0.7 ? 1 : roll < 0.75 ? 2 : 3;
  f.r = [1.0, 1.6, 2.3, 3.2][f.tier];
  f.vy = 26 + f.r * 17 + Math.random() * 16;
  f.swayAmp = 5 + Math.random() * 18;
  f.swayFreq = 0.25 + Math.random() * 0.9;
  f.phase = Math.random() * Math.PI * 2;
  f.alpha = 0.35 + Math.random() * 0.55;
  f.drag = 0.55 + Math.random() * 0.75;
  if (fromTop) {
    f.x = Math.random() * (W + 120) - 60;
    f.y = -8 - Math.random() * 60;
  }
}

function seedFlakes() {
  flakes = [];
  const n = targetFlakeCount();
  for (let i = 0; i < n; i++) flakes.push(makeFlake(true));
}

function updateFlakes(dt) {
  const target = targetFlakeCount();
  while (flakes.length < target) flakes.push(makeFlake(false));
  if (flakes.length > target) flakes.length = target;

  const calm = S.clamp(Number(settings.atmosphereSpeed) || 0.55, 0.2, 2.0);
  const wind =
    (6 + 5 * Math.sin(timeSec * 0.14) + 3 * Math.sin(timeSec * 0.43 + 1.7)) *
    (0.65 + calm * 0.55) *
    (1 + idleFactor * 1.3);
  const fallMul = (1 + idleFactor * 1.0) * speedMul;

  for (let i = 0; i < flakes.length; i++) {
    const f = flakes[i];
    const fromY = f.y;
    const gust = Math.sin(timeSec * 0.9 + f.x * 0.004) * 4 * calm * (1 + idleFactor);
    const flutter = Math.cos(timeSec * (f.swayFreq * 1.1) + f.phase) * (3.5 - f.r) * 1.8 * calm;
    f.y += (f.vy * fallMul + flutter) * dt;
    f.x += ((wind + gust) * f.drag + Math.sin(timeSec * f.swayFreq * 0.8 + f.phase) * f.swayAmp * (0.65 + calm * 0.45)) * dt;

    if (f.x < -80) f.x += W + 160;
    else if (f.x > W + 80) f.x -= W + 160;

    if (f.y > 0) {
      // a window top or icon between here and there catches it first
      const ledge = ledgeBetween(f.x, fromY, f.y);
      if (ledge) {
        const ci = S.clamp(((f.x - ledge.x1) / COL_W) | 0, 0, ledge.cols - 1);
        const gain = ledge.kind === 'icon' ? 0.22 : 0.65;
        ledge.depth[ci] = Math.min(
          ledge.maxHeight,
          ledge.depth[ci] + f.r * gain * (1 + idleFactor * 1.2)
        );
        if (f.r > 2.0 && Math.random() < (ledge.kind === 'icon' ? 0.03 : 0.12)) {
          spawnPowder(f.x, ledge.y - 1, (Math.random() - 0.5) * 32, -14 - Math.random() * 20, 0.85);
        }
        respawnFlake(f);
        continue;
      }

      const ci = f.x <= 0 ? 0 : f.x >= W ? cols - 1 : (f.x / COL_W) | 0;
      const surface = H - surfaceDepth(ci);
      if (f.y >= surface) {
        S.deposit(depth, ci, f.r * 0.5 * (0.6 + Math.random() * 0.8), H * 0.995);
        if (f.r > 2.1 && Math.random() < 0.08) {
          spawnPowder(f.x, surface, (Math.random() - 0.5) * 36, -16 - Math.random() * 22, 0.85);
        }
        respawnFlake(f);
      }
    }
  }
}

/* ------------------------------------------------------------------ height */

function updateHeight(dt) {
  const driftScale = S.clamp((Number(settings.driftAmount) || 75) / 100, 0.1, 1.5);
  const normalCap = S.normalCapFor(H) * driftScale;
  const cap = S.capFor(H, idleFactor, normalCap);

  let grow = 0.55 * intensityMul * (settings.enabled ? 1 : 0);
  grow *= 1 + idleFactor * 9;

  S.growStep(depth, noise, room, grow, cap, dt);

  if (settings.melt) {
    const f = Math.exp(-dt / 70);
    for (let i = 0; i < cols; i++) depth[i] *= f;
  }

  // thaw after a snow day, so a buried screen is never permanent
  if (thawBoost > 0) {
    const bite = thawBoost * dt;
    for (let i = 0; i < cols; i++) depth[i] = Math.max(0, depth[i] - bite * (0.5 + noise[i]));
    thawBoost = Math.max(0, thawBoost - 5.5 * dt);
  }

  if (clearSpeed > 0) {
    const k = Math.min(1, clearSpeed * dt);
    for (let i = 0; i < cols; i++) depth[i] *= 1 - k;
    clearSpeed = Math.max(0, clearSpeed - 1.8 * dt);
    if (clearSpeed === 0) {
      depth.fill(0);
      powder.length = 0;
    }
  }

  // A dug trench holds its walls for a few seconds, then slowly relaxes.
  for (let i = 0; i < cols; i++) {
    if (hold[i] > 0) hold[i] = Math.max(0, hold[i] - dt / 3.5);
  }
  S.slump(depth, TALUS, 3, hold);
}

/**
 * The drift has to run down into the corners instead of meeting the left and
 * right screen edges in a vertical cut. This is a *surface* transform, not a
 * clamp on the heightmap: the talus rule would keep pushing snow into a clamped
 * corner and the drift would slowly bleed away.
 */
function taperAt(i) {
  const x = i * COL_W + COL_W / 2;
  const nearest = Math.min(x, W - x);
  if (nearest >= edgeReach) return 1;
  const t = nearest / edgeReach;
  return t * t * (3 - 2 * t); // smoothstep
}

/** The snow height actually seen at a column, with the edges rounded off. */
function surfaceDepth(i) {
  return depth[i] * taperAt(i);
}

/* ------------------------------------------------------------------- shovel */

/* ------------------------------------------------------------------ ledges */

function ledgeSeed(id) {
  let h = (Number(id) || 1) >>> 0;
  h = ((h ^ (h >>> 16)) * 0x45d9f3b) >>> 0;
  return (h % 10000) / 10;
}

function buildLedgeDrips(cols, seed, isIcon) {
  const drips = new Float32Array(cols);
  const maxDrip = isIcon ? 4.5 : 15.5;
  for (let i = 0; i < cols; i++) {
    const t = cols <= 1 ? 0.5 : i / (cols - 1);
    const edge = Math.sin(t * Math.PI);
    const wave =
      0.5 +
      0.34 * Math.sin(i * 0.42 + seed) +
      0.28 * Math.sin(i * 0.95 + seed * 1.7) +
      0.18 * Math.cos(i * 1.65 + seed * 2.3);
    const lobe = Math.pow(S.clamp(wave, 0, 1.15), 1.55);
    drips[i] = maxDrip * lobe * (0.25 + 0.75 * edge);
  }
  return drips;
}

function buildLedgeDots(span, seed) {
  const count = Math.min(28, Math.max(4, Math.round(span / 36)));
  const dots = [];
  let s = Math.floor(seed * 1000) >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    dots.push({
      t: 0.06 + rnd() * 0.88,
      yFrac: -0.55 + rnd() * 1.05,
      r: 0.8 + rnd() * 1.3,
      blue: rnd() < 0.65,
    });
  }
  return dots;
}

function resampleLedge(ledge, cols) {
  const next = new Float32Array(cols);
  for (let i = 0; i < cols; i++) {
    const source = Math.min(ledge.cols - 1, Math.floor((i * ledge.cols) / cols));
    next[i] = ledge.depth[source] || 0;
  }
  ledge.depth = next;
  ledge.cols = cols;
  ledge.noise = S.smoothNoise(cols, ledge.seed);
  ledge.room = new Float32Array(cols);
  ledge.drips = buildLedgeDrips(cols, ledge.seed, ledge.kind === 'icon');
  ledge.dots = buildLedgeDots(ledge.x2 - ledge.x1, ledge.seed);
}

/** The snow on a moved window falls off in puffs and lands on whatever is below. */
function shedLedge(ledge) {
  let volume = 0;
  for (let i = 0; i < ledge.cols; i++) volume += ledge.depth[i];

  if (volume > 3) {
    // it comes off as a curtain along the whole edge, in lumps that fall to
    // whatever is below — the ground drift or another window
    const lumps = Math.min(90, 4 + Math.floor(volume / 3));
    const span = ledge.x2 - ledge.x1;
    for (let k = 0; k < lumps; k++) {
      const x = ledge.x1 + Math.random() * span;
      spawnPowder(
        x,
        ledge.y - 1 - Math.random() * 3,
        (Math.random() - 0.5) * 90,
        -8 - Math.random() * 40,
        1.0 + Math.random() * 2.2
      );
    }
  }
  ledge.depth.fill(0);
}

/** Receives the rectangles of the other apps' windows for this display. */
function setWindows(list) {
  if ((!settings.windowSnow && !settings.iconSnow) || !Array.isArray(list)) {
    if (ledges.size) ledges.clear();
    windowRects = [];
    return;
  }

  windowRects = list;
  const now = performance.now();
  const seen = new Set();

  let frontWindowZ = Infinity;
  for (const w of list) {
    if (w.kind !== 'icon') {
      const z = Number.isFinite(w.z) ? w.z : 0;
      if (z < frontWindowZ) frontWindowZ = z;
    }
  }

  const winScale = S.clamp((Number(settings.windowAmount) || 100) / 100, 0.1, 1.5);
  const iconScale = S.clamp((Number(settings.iconAmount) || 40) / 100, 0.1, 1.5);
  const iconCov = S.clamp(Number(settings.iconCoverage) ?? 18, 0, 100);

  for (const w of list) {
    const isIcon = w.kind === 'icon';
    if (isIcon && !settings.iconSnow) continue;
    if (!isIcon && !settings.windowSnow) continue;

    const wz = Number.isFinite(w.z) ? w.z : 0;
    if (!isIcon && settings.foregroundOnly && wz > frontWindowZ) continue;

    const seed = ledgeSeed(w.id);
    if (isIcon && (Math.floor(seed * 17) % 100) >= iconCov) continue;

    const x1 = Math.max(-COL_W, w.x);
    const x2 = Math.min(W + COL_W, w.x + w.w);
    if (x2 - x1 < (isIcon ? 26 : 80)) continue;
    if (w.y < 2 || w.y > H - 6) continue; // off the top or the bottom

    // Snow may only settle where it can sit without touching the menu bar
    const room = w.y - topInset - 2;
    const fullHeight = !isIcon && w.h >= H * 0.85;
    if (room < (isIcon ? 14 : fullHeight ? LEDGE_FULL_HEIGHT_ROOM : LEDGE_HEADROOM)) continue;
    seen.add(w.id);

    const cols = Math.max(2, Math.ceil((x2 - x1) / COL_W));
    const rawMax = isIcon ? ICON_LEDGE_MAX * iconScale * 1.5 : LEDGE_MAX * winScale;
    const maxCap = Math.min(Math.max(2.5, rawMax), room);
    const ledge = ledges.get(w.id);

    if (!ledge) {
      const anchorT = (Math.floor(seed) % 2 === 0) ? 0.82 : 0.18;
      ledges.set(w.id, {
        id: w.id,
        kind: isIcon ? 'icon' : 'window',
        seed,
        z: wz,
        x1,
        x2,
        y: w.y,
        cols,
        depth: new Float32Array(cols),
        noise: S.smoothNoise(cols, seed),
        room: new Float32Array(cols),
        drips: buildLedgeDrips(cols, seed, isIcon),
        dots: buildLedgeDots(x2 - x1, seed),
        prevX: x1,
        prevY: w.y,
        at: now,
        seenAt: now,
        stillSec: 0,
        freeze: 0,
        snowmanProgress: 0,
        snowmanT: anchorT,
        canSnowman: !isIcon && x2 - x1 >= 220 && Math.floor(seed) % 2 === 0,
        gradBlue: null,
        gradWhite: null,
        gradY: -1,
        gradMax: -1,
        visible: true,
        maxHeight: maxCap,
      });
      continue;
    }

    const dt = Math.max(0.008, (now - ledge.at) / 1000);
    const moved = Math.hypot(x1 - ledge.prevX, w.y - ledge.prevY);
    if (moved > 3) {
      if (moved / dt > LEDGE_SHED_SPEED) shedLedge(ledge);
      if (ledge.freeze > 0.12) {
        const span = ledge.x2 - ledge.x1;
        for (let k = 0; k < 12; k++) {
          shatterIce(ledge.x1 + Math.random() * span, ledge.y + 4, 1, -40);
        }
      }
      if (ledge.snowmanProgress > 0.15) {
        const sx = ledge.x1 + (ledge.x2 - ledge.x1) * ledge.snowmanT;
        for (let k = 0; k < 10; k++) {
          spawnPowder(sx + (Math.random() - 0.5) * 24, ledge.y - 6, (Math.random() - 0.5) * 80, -30 - Math.random() * 60, 1.3);
        }
      }
      ledge.stillSec = 0;
      ledge.freeze = 0;
      ledge.snowmanProgress = 0;
    }

    ledge.x1 = x1;
    ledge.x2 = x2;
    ledge.y = w.y;
    ledge.kind = isIcon ? 'icon' : 'window';
    ledge.z = wz;
    ledge.maxHeight = maxCap;
    ledge.canSnowman = !isIcon && x2 - x1 >= 220 && Math.floor(seed) % 2 === 0;
    ledge.prevX = x1;
    ledge.prevY = w.y;
    ledge.at = now;
    ledge.seenAt = now;
    if (cols !== ledge.cols) resampleLedge(ledge, cols);
  }

  for (const [id, ledge] of ledges) {
    if (!seen.has(id)) {
      shedLedge(ledge);
      ledges.delete(id);
    } else if (now - ledge.seenAt > 1500) {
      ledges.delete(id);
    }
  }

  // A window or icon that is covered by a window in front of it keeps no visible snow.
  for (const ledge of ledges.values()) computeVisibility(ledge);
}

/**
 * Column by column: is this part of the window's top edge in front of every
 * other window (and therefore able to hold visible snow)?
 */
function computeVisibility(ledge) {
  const covered = new Uint8Array(ledge.cols);
  const capTop = ledge.y - ledge.maxHeight - 2;
  const capBot = ledge.y + 10;

  for (let i = 0; i < windowRects.length; i++) {
    const w = windowRects[i];
    if (w.id === ledge.id) continue;
    const wz = Number.isFinite(w.z) ? w.z : i;
    if (wz >= ledge.z) continue; // it is behind this window
    if (w.y > capBot || w.y + w.h < capTop) continue; // does not cover the cap band

    const from = Math.max(0, Math.floor((w.x - ledge.x1) / COL_W));
    const to = Math.min(ledge.cols - 1, Math.ceil((w.x + w.w - ledge.x1) / COL_W));
    for (let c = from; c <= to; c++) covered[c] = 1;
  }

  ledge.covered = covered;
  let visibleCount = 0;
  for (let i = 0; i < ledge.cols; i++) {
    if (!covered[i]) visibleCount++;
  }
  // Hide desktop icons completely if significantly covered so tiny slivers don't peek around window edges
  if (ledge.kind === 'icon') {
    ledge.visible = visibleCount > ledge.cols * 0.65;
  } else {
    ledge.visible = visibleCount > 0;
  }
}

/** First window top the flake crossed on its way down, if any. */
function ledgeBetween(x, fromY, toY) {
  let frontmost = null;
  for (const ledge of ledges.values()) {
    if (!ledge.visible) continue;
    if (ledge.y < fromY || ledge.y > toY) continue;
    if (x < ledge.x1 || x > ledge.x2) continue;
    const ci = S.clamp(((x - ledge.x1) / COL_W) | 0, 0, ledge.cols - 1);
    if (ledge.covered && ledge.covered[ci]) continue; // behind another window there
    if (!frontmost || ledge.z < frontmost.z) frontmost = ledge;
  }
  return frontmost;
}

/** When snow on an icon or window reaches capacity, heavy chunks naturally slide off. */
function shedOverflow(ledge, isIcon) {
  const threshold = ledge.maxHeight * (isIcon ? 0.88 : 0.92);
  let over = false;
  for (let i = 0; i < ledge.cols; i++) {
    if (ledge.depth[i] >= threshold) {
      over = true;
      break;
    }
  }
  if (!over) return;

  // Shed a random clump (or the whole light cap on an icon) as falling snow
  const start = isIcon ? 0 : Math.floor(Math.random() * Math.max(1, ledge.cols * 0.65));
  const end = isIcon
    ? ledge.cols - 1
    : Math.min(ledge.cols - 1, start + Math.max(4, Math.floor(ledge.cols * 0.35)));
  const keepRatio = isIcon ? 0.35 : 0.45;
  let shedCount = 0;

  for (let i = start; i <= end; i++) {
    if (ledge.covered && ledge.covered[i]) continue;
    const drop = ledge.depth[i] * (1 - keepRatio);
    if (drop < 1.2) continue;
    ledge.depth[i] *= keepRatio;
    if (shedCount < (isIcon ? 8 : 24) && Math.random() < (isIcon ? 0.65 : 0.45)) {
      const x = ledge.x1 + i * COL_W + Math.random() * COL_W;
      spawnPowder(
        x,
        ledge.y + 2,
        (Math.random() - 0.5) * 45,
        15 + Math.random() * 45,
        1.0 + Math.random() * (isIcon ? 1.1 : 1.9)
      );
      shedCount++;
    }
  }
}

function updateLedges(dt) {
  if (!ledges.size) return;
  const winScale = S.clamp((Number(settings.windowAmount) || 100) / 100, 0.1, 1.5);
  const iconScale = S.clamp((Number(settings.iconAmount) || 40) / 100, 0.1, 1.5);
  const baseGrow = 0.32 * intensityMul * winScale * (settings.enabled ? 1 : 0) * (1 + idleFactor * 3.0);
  const iconGrow = 0.06 * intensityMul * iconScale * (settings.enabled ? 1 : 0) * (1 + idleFactor * 1.4);
  const meltFactor = settings.melt ? Math.exp(-dt / 55) : 1;
  const freezeScale = settings.idleSigns ? S.clamp((Number(settings.freezeIntensity) ?? 70) / 100, 0, 1.5) : 0;
  const freezeWait = demoStarted ? 3 : 10;
  const snowmanWait = demoStarted ? 3 : 12;

  for (const ledge of ledges.values()) {
    if (!ledge.visible) continue;
    const isIcon = ledge.kind === 'icon';
    const grow = isIcon ? iconGrow : baseGrow;
    if (grow > 0) {
      const cov = ledge.covered;
      for (let i = 0; i < ledge.cols; i++) {
        if (cov && cov[i]) continue;
        const headroom = 1 - Math.min(0.998, ledge.depth[i] / ledge.maxHeight);
        const r = headroom > 0 ? Math.pow(headroom, 0.65) : 0;
        ledge.room[i] = r;
        if (r <= 0) continue;
        const d = Math.min(
          ledge.maxHeight - ledge.depth[i],
          grow * dt * (0.32 + ledge.noise[i] * 1.36) * r
        );
        if (d > 0) ledge.depth[i] += d;
      }
    }
    if (settings.melt) {
      for (let i = 0; i < ledge.cols; i++) ledge.depth[i] *= meltFactor;
    }
    if (thawBoost > 0) {
      const bite = thawBoost * 0.45 * dt;
      for (let i = 0; i < ledge.cols; i++) ledge.depth[i] = Math.max(0, ledge.depth[i] - bite);
    }
    if (clearSpeed > 0) {
      const k = Math.min(1, clearSpeed * dt);
      for (let i = 0; i < ledge.cols; i++) ledge.depth[i] *= 1 - k;
    }
    S.slump(ledge.depth, isIcon ? 0.85 : 1.05, 2, ledge.covered);

    if (!isIcon && settings.enabled) {
      ledge.stillSec = (ledge.stillSec || 0) + dt;
      if (freezeScale > 0 && ledge.stillSec > freezeWait) {
        ledge.freeze = Math.min(1, (ledge.freeze || 0) + dt / 20);
      } else if (freezeScale === 0) {
        ledge.freeze = 0;
      }

      if (settings.windowSnowmen && ledge.canSnowman && ledge.stillSec > snowmanWait) {
        const ci = Math.min(ledge.cols - 1, Math.round(ledge.snowmanT * (ledge.cols - 1)));
        const uncovered = !(ledge.covered && ledge.covered[ci]);
        if (uncovered && ledge.depth[ci] >= 2.5) {
          ledge.snowmanProgress = Math.min(1, (ledge.snowmanProgress || 0) + dt / 24);
        }
      } else if (!settings.windowSnowmen) {
        ledge.snowmanProgress = 0;
      }
    }

    if (settings.enabled && Math.random() < (isIcon ? 0.08 : 0.05)) {
      shedOverflow(ledge, isIcon);
    }
  }
}

function getUncoveredCapSegments(ledge) {
  const segs = [];
  let inSeg = false;
  let c0 = 0;
  for (let i = 0; i < ledge.cols; i++) {
    const cov = ledge.covered && ledge.covered[i];
    if (!cov && !inSeg) {
      inSeg = true;
      c0 = i;
    } else if (cov && inSeg) {
      inSeg = false;
      if (i - 1 >= c0) segs.push({ c0, c1: i - 1 });
    }
  }
  if (inSeg && ledge.cols - 1 >= c0) segs.push({ c0, c1: ledge.cols - 1 });
  return segs;
}

function traceLedgeSegmentCap(ledge, seg, shiftY) {
  const { c0, c1 } = seg;
  const x1 = ledge.x1 + c0 * COL_W;
  const x2 = Math.min(ledge.x2, ledge.x1 + (c1 + 1) * COL_W);
  const segSpan = x2 - x1;
  const count = c1 - c0 + 1;
  const steps = Math.min(count, 160);
  const taper = Math.min(segSpan * 0.12, 14);
  const startY = ledge.y + shiftY;

  ctx.beginPath();
  ctx.moveTo(x1, startY);

  // Pillowy top contour strictly inside uncovered segment [c0 .. c1]
  let prevX = x1;
  let prevY = startY;
  for (let i = 0; i < steps; i++) {
    const t = steps === 1 ? 0 : i / (steps - 1);
    const x = x1 + t * segSpan;
    const ci = S.clamp(c0 + Math.round(t * (count - 1)), c0, c1);
    const edge = Math.min(1, (t * segSpan) / taper, ((1 - t) * segSpan) / taper);
    const h = Math.min(ledge.maxHeight, Math.max(0, ledge.depth[ci])) * (0.25 + 0.75 * Math.max(0, edge));
    const y = ledge.y - h + shiftY;
    const mx = (prevX + x) / 2;
    const my = (prevY + y) / 2;
    ctx.quadraticCurveTo(prevX, prevY, mx, my);
    prevX = x;
    prevY = y;
  }
  ctx.lineTo(x2, startY);

  // Organic hanging drips strictly inside uncovered segment [c1 .. c0]
  prevX = x2;
  prevY = startY;
  for (let i = steps - 1; i >= 0; i--) {
    const t = steps === 1 ? 0 : i / (steps - 1);
    const x = x1 + t * segSpan;
    const ci = S.clamp(c0 + Math.round(t * (count - 1)), c0, c1);
    const edge = Math.min(1, (t * segSpan) / taper, ((1 - t) * segSpan) / taper);
    const fill = S.clamp(ledge.depth[ci] / Math.max(3, ledge.maxHeight * 0.55), 0, 1);
    const drip = (ledge.drips ? ledge.drips[ci] : 4) * fill * edge;
    const y = ledge.y + 1.5 * edge + drip + shiftY;
    const mx = (prevX + x) / 2;
    const my = (prevY + y) / 2;
    ctx.quadraticCurveTo(prevX, prevY, mx, my);
    prevX = x;
    prevY = y;
  }
  ctx.closePath();
}

/** Organic wavy white upper contour inside an uncovered ledge segment. */
function traceLedgeSegmentWhiteWave(ledge, seg, peak) {
  const { c0, c1 } = seg;
  const x1 = ledge.x1 + c0 * COL_W;
  const x2 = Math.min(ledge.x2, ledge.x1 + (c1 + 1) * COL_W);
  const segSpan = x2 - x1;
  const fullSpan = Math.max(1, ledge.x2 - ledge.x1);
  const count = c1 - c0 + 1;
  const steps = Math.min(count, 160);
  const taper = Math.min(segSpan * 0.12, 14);

  ctx.beginPath();
  ctx.moveTo(x1, ledge.y);
  let prevX = x1;
  let prevY = ledge.y;

  for (let i = 0; i < steps; i++) {
    const t = steps === 1 ? 0 : i / (steps - 1);
    const x = x1 + t * segSpan;
    const ci = S.clamp(c0 + Math.round(t * (count - 1)), c0, c1);
    const edge = Math.min(1, (t * segSpan) / taper, ((1 - t) * segSpan) / taper);
    const h = Math.min(ledge.maxHeight, Math.max(0, ledge.depth[ci])) * (0.25 + 0.75 * Math.max(0, edge));
    const y = ledge.y - h - 1;
    const mx = (prevX + x) / 2;
    const my = (prevY + y) / 2;
    ctx.quadraticCurveTo(prevX, prevY, mx, my);
    prevX = x;
    prevY = y;
  }
  ctx.lineTo(x2, ledge.y);

  // Scalloped bottom wave inside the segment
  prevX = x2;
  prevY = ledge.y;
  for (let i = steps - 1; i >= 0; i--) {
    const t = steps === 1 ? 0 : i / (steps - 1);
    const x = x1 + t * segSpan;
    const fullT = (x - ledge.x1) / fullSpan;
    const ci = S.clamp(c0 + Math.round(t * (count - 1)), c0, c1);
    const fill = S.clamp(ledge.depth[ci] / Math.max(3, ledge.maxHeight * 0.55), 0, 1);
    const wave =
      0.5 +
      0.32 * Math.sin(fullT * 15 + ledge.seed) +
      0.18 * Math.cos(fullT * 29 + ledge.seed * 1.6);
    const baseDrip = ledge.drips ? ledge.drips[ci] : 4;
    const y = ledge.y - Math.max(1.5, peak * 0.25) + baseDrip * fill * wave * 0.42;
    const mx = (prevX + x) / 2;
    const my = (prevY + y) / 2;
    ctx.quadraticCurveTo(prevX, prevY, mx, my);
    prevX = x;
    prevY = y;
  }
  ctx.closePath();
}

/** Draws translucent icicles, frosted border sheen & frost glints along a stationary window. */
function drawWindowFreeze(ledge, span) {
  const f = (ledge.freeze || 0) * S.clamp((Number(settings.freezeIntensity) ?? 70) / 100, 0, 1.5);
  if (f <= 0.04) return;

  ctx.save();
  // Translucent frosted border sheen along the window's top edge
  const frostGrad = ctx.createLinearGradient(0, ledge.y - 4, 0, ledge.y + 14);
  frostGrad.addColorStop(0, `rgba(225,245,255,${Math.min(0.6, 0.42 * f)})`);
  frostGrad.addColorStop(1, 'rgba(180,224,250,0)');
  ctx.fillStyle = frostGrad;
  for (let i = 0; i < ledge.cols; i++) {
    if (ledge.covered && ledge.covered[i]) continue;
    ctx.fillRect(ledge.x1 + i * COL_W, ledge.y - 2, COL_W + 0.5, 14);
  }

  const icicleCount = Math.min(30, Math.max(5, Math.floor(span / 38)));
  for (let k = 0; k < icicleCount; k++) {
    const t = (k + 0.5) / icicleCount;
    const ci = Math.min(ledge.cols - 1, Math.round(t * (ledge.cols - 1)));
    if (ledge.covered && ledge.covered[ci]) continue;
    const ix = ledge.x1 + t * span;
    const wave = 0.5 + 0.5 * Math.sin(k * 2.7 + ledge.seed);
    const len = (8 + wave * 20) * Math.min(1.25, f);
    const hw = 2.3 + wave * 1.6;

    const grad = ctx.createLinearGradient(ix, ledge.y, ix, ledge.y + len);
    grad.addColorStop(0, `rgba(224,246,255,${0.84 * Math.min(1, f)})`);
    grad.addColorStop(1, `rgba(135,204,248,${0.92 * Math.min(1, f)})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(ix - hw, ledge.y + 1);
    ctx.lineTo(ix + hw, ledge.y + 1);
    ctx.quadraticCurveTo(ix + hw * 0.3, ledge.y + len * 0.65, ix, ledge.y + len);
    ctx.quadraticCurveTo(ix - hw * 0.3, ledge.y + len * 0.65, ix - hw, ledge.y + 1);
    ctx.closePath();
    ctx.fill();

    // Specular ice highlight
    ctx.strokeStyle = `rgba(255,255,255,${0.78 * Math.min(1, f)})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(ix - hw * 0.35, ledge.y + 2);
    ctx.lineTo(ix - hw * 0.08, ledge.y + len * 0.74);
    ctx.stroke();
  }

  // Frosted star glints near the window top corners
  const glintA = Math.min(0.92, f * 0.8) * (0.5 + 0.5 * Math.sin(timeSec * 1.8 + ledge.seed));
  ctx.strokeStyle = `rgba(232,248,255,${glintA})`;
  ctx.lineWidth = 1.4;
  for (const gx of [ledge.x1 + 14, ledge.x2 - 14]) {
    const ci = S.clamp(((gx - ledge.x1) / COL_W) | 0, 0, ledge.cols - 1);
    if (ledge.covered && ledge.covered[ci]) continue;
    const gy = ledge.y - 3;
    ctx.beginPath();
    ctx.moveTo(gx - 5, gy);
    ctx.lineTo(gx + 5, gy);
    ctx.moveTo(gx, gy - 5);
    ctx.lineTo(gx, gy + 5);
    ctx.stroke();
  }
  ctx.restore();
}

/** Gradually builds a varied cel-shaded snowman on top of a stationary window. */
function drawWindowSnowman(ledge, span) {
  const p = ledge.snowmanProgress || 0;
  if (p <= 0.03) return;
  const ci = Math.min(ledge.cols - 1, Math.round(ledge.snowmanT * (ledge.cols - 1)));
  if (ledge.covered && ledge.covered[ci]) return;

  const palettes = [
    ['#FF5A5F', '#D9383E'],
    ['#2EC4B6', '#1C8E84'],
    ['#3A86FF', '#225EC4'],
    ['#FFB703', '#D48A00'],
    ['#9B5DE5', '#6E36B5'],
  ];
  const v = Math.floor(ledge.seed * 7);
  const [scarf, scarfDark] = palettes[v % palettes.length];
  const hatStyle = v % 3; // 0: tophat, 1: beanie, 2: earmuffs
  const scale = 0.9 + ((v % 5) * 0.055);

  const sx = ledge.x1 + span * ledge.snowmanT;
  const baseY = ledge.y - Math.min(ledge.maxHeight, ledge.depth[ci]) * 0.65;

  const drawBall = (cx, cy, r) => {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#B8E0FA';
    ctx.beginPath();
    ctx.arc(cx - r * 0.15, cy + r * 0.55, r * 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(128,184,232,0.85)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  };

  ctx.save();
  // Stage 1: Base snowball
  const s1 = S.clamp(p / 0.3, 0, 1);
  const r1 = 8.4 * scale * s1;
  const y1 = baseY - r1 * 0.72;
  if (s1 > 0.05) drawBall(sx, y1, r1);

  // Stage 2: Middle torso snowball + buttons
  const s2 = S.clamp((p - 0.28) / 0.28, 0, 1);
  const r2 = 6.1 * scale * s2;
  const y2 = y1 - r1 * 0.78 - r2 * 0.75;
  if (s2 > 0.05) {
    drawBall(sx, y2, r2);
    if (s2 > 0.6) {
      ctx.fillStyle = v % 2 === 0 ? '#142D4C' : scarfDark;
      ctx.beginPath();
      ctx.arc(sx, y2 - 1.5 * scale, 1.0, 0, Math.PI * 2);
      ctx.arc(sx, y2 + 1.8 * scale, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Stage 3: Head + eyes + carrot nose
  const s3 = S.clamp((p - 0.55) / 0.24, 0, 1);
  const r3 = 4.6 * scale * s3;
  const y3 = y2 - r2 * 0.76 - r3 * 0.75;
  if (s3 > 0.05) {
    drawBall(sx, y3, r3);
    if (s3 > 0.65) {
      ctx.fillStyle = '#0B1E36';
      ctx.beginPath();
      ctx.arc(sx - 1.5 * scale, y3 - 0.8 * scale, 0.8, 0, Math.PI * 2);
      ctx.arc(sx + 1.5 * scale, y3 - 0.8 * scale, 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FB8500';
      const noseDir = v % 2 === 0 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(sx, y3 + 0.2);
      ctx.lineTo(sx + 4.2 * noseDir * scale, y3 + 1.1);
      ctx.lineTo(sx, y3 + 1.9);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Stage 4: Scarf + varied hat/earmuffs + twig arms
  const s4 = S.clamp((p - 0.78) / 0.22, 0, 1);
  if (s4 > 0.1) {
    ctx.globalAlpha = s4;
    ctx.fillStyle = scarf;
    ctx.fillRect(sx - 4.5 * scale, y2 - r2 * 0.85, 9 * scale, 2.2);
    ctx.fillRect(sx + 1.4 * scale, y2 - r2 * 0.85 + 2, 2.2, 4.4);
    ctx.strokeStyle = '#8C5A3C';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(sx - r2 * 0.85, y2 - 1);
    ctx.lineTo(sx - r2 - 5 * scale, y2 - 5 * scale);
    ctx.moveTo(sx + r2 * 0.85, y2 - 1);
    ctx.lineTo(sx + r2 + 5 * scale, y2 - 5 * scale);
    ctx.stroke();

    const hatY = y3 - r3 * 0.85;
    if (hatStyle === 0) {
      ctx.fillStyle = '#142D4C';
      ctx.fillRect(sx - 5.5 * scale, hatY - 1.5, 11 * scale, 2);
      ctx.fillRect(sx - 3.6 * scale, hatY - 7.5, 7.2 * scale, 6.2);
      ctx.fillStyle = scarf;
      ctx.fillRect(sx - 3.6 * scale, hatY - 3, 7.2 * scale, 1.5);
    } else if (hatStyle === 1) {
      ctx.fillStyle = scarf;
      ctx.beginPath();
      ctx.arc(sx, hatY, 4.4 * scale, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = scarfDark;
      ctx.fillRect(sx - 4.8 * scale, hatY - 1.2, 9.6 * scale, 2.2);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(sx, hatY - 4.8 * scale, 1.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = scarfDark;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, y3, r3 + 1.2, Math.PI * 1.1, -Math.PI * 0.1);
      ctx.stroke();
      ctx.fillStyle = scarf;
      ctx.beginPath();
      ctx.arc(sx - r3 - 0.8, y3, 2.1, 0, Math.PI * 2);
      ctx.arc(sx + r3 + 0.8, y3, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawLedges() {
  if (!ledges.size) return;

  for (const ledge of ledges.values()) {
    const span = ledge.x2 - ledge.x1;
    if (span < 24) continue;
    if (!ledge.visible) continue;

    let peak = 0;
    for (let i = 0; i < ledge.cols; i++) if (ledge.depth[i] > peak) peak = ledge.depth[i];
    if (peak < 0.4) continue;

    if (!ledge.gradBlue || ledge.gradY !== ledge.y || ledge.gradMax !== ledge.maxHeight) {
      const gb = ctx.createLinearGradient(0, ledge.y - ledge.maxHeight, 0, ledge.y + 16);
      gb.addColorStop(0, 'rgba(218,240,255,0.98)');
      gb.addColorStop(1, 'rgba(156,206,244,0.98)');
      const gw = ctx.createLinearGradient(0, ledge.y - ledge.maxHeight, 0, ledge.y + 8);
      gw.addColorStop(0, 'rgba(255,255,255,1)');
      gw.addColorStop(1, 'rgba(244,250,255,0.98)');
      ledge.gradBlue = gb;
      ledge.gradWhite = gw;
      ledge.gradY = ledge.y;
      ledge.gradMax = ledge.maxHeight;
    }

    const segments = getUncoveredCapSegments(ledge);
    if (!segments.length) continue;

    if (ledge.kind === 'window') {
      drawWindowFreeze(ledge, span);
      drawWindowSnowman(ledge, span);
    }

    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];
      const segW = (seg.c1 - seg.c0 + 1) * COL_W;
      if (segW < 12) continue;

      let segPeak = 0;
      for (let i = seg.c0; i <= seg.c1; i++) if (ledge.depth[i] > segPeak) segPeak = ledge.depth[i];
      if (segPeak < 0.4) continue;

      // 1. Soft shadow underneath + icy-blue base strictly on this uncovered stretch
      ctx.save();
      traceLedgeSegmentCap(ledge, seg, 0);
      ctx.shadowColor = 'rgba(12,34,68,0.26)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2.5;
      ctx.fillStyle = ledge.gradBlue;
      ctx.fill();
      ctx.restore();

      // 2. Wavy cel-shaded white upper mass clipped inside this segment
      ctx.save();
      traceLedgeSegmentCap(ledge, seg, 0);
      ctx.clip();
      traceLedgeSegmentWhiteWave(ledge, seg, segPeak);
      ctx.fillStyle = ledge.gradWhite;
      ctx.fill();

      // 3. Subtle illustrated stipple dots inside this segment
      if (ledge.dots) {
        const segX1 = ledge.x1 + seg.c0 * COL_W;
        const segX2 = Math.min(ledge.x2, ledge.x1 + (seg.c1 + 1) * COL_W);
        for (let d = 0; d < ledge.dots.length; d++) {
          const dot = ledge.dots[d];
          const dx = ledge.x1 + dot.t * span;
          if (dx < segX1 + 3 || dx > segX2 - 3) continue;
          const ci = Math.min(ledge.cols - 1, Math.round(dot.t * (ledge.cols - 1)));
          if (ledge.depth[ci] < 3) continue;
          const dy = ledge.y + dot.yFrac * Math.min(ledge.maxHeight, ledge.depth[ci]);
          ctx.fillStyle = dot.blue ? 'rgba(150,202,240,0.55)' : 'rgba(255,255,255,0.85)';
          ctx.beginPath();
          ctx.arc(dx, dy, dot.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 4. Clean icy-blue outline strictly around this uncovered segment
      traceLedgeSegmentCap(ledge, seg, 0);
      ctx.strokeStyle = 'rgba(128,184,232,0.85)';
      ctx.lineWidth = 1.3;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }
}

function spawnPowder(x, y, vx, vy, r, kind = 'snow', colorOverride = null) {
  if (settings.particlesEnabled === false) return;
  if (powder.length >= MAX_POWDER) return;
  const color =
    colorOverride ||
    (kind === 'spark'
      ? Math.random() < 0.55
        ? '#FFD166'
        : Math.random() < 0.5
        ? '#72EFDD'
        : '#FFFFFF'
      : null);
  powder.push({
    x,
    y,
    vx,
    vy,
    r,
    kind,
    color,
    phase: Math.random() * Math.PI * 2,
    life:
      kind === 'spark'
        ? 0.9 + Math.random() * 0.9
        : kind === 'water'
        ? 0.45 + Math.random() * 0.45
        : kind === 'steam'
        ? 0.7 + Math.random() * 0.6
        : 1.4 + Math.random() * 1.4,
    a: kind === 'steam' ? 0.28 + Math.random() * 0.22 : 0.55 + Math.random() * 0.45,
  });
}

function shatterIce(x, y, count = 4, upVy = -90) {
  if (settings.particlesEnabled === false) return;
  if (window.SnowSound) window.SnowSound.playIceShatter(count);
  for (let i = 0; i < count; i++) {
    if (shards.length >= MAX_SHARDS) break;
    shards.push({
      x: x + (Math.random() - 0.5) * 18,
      y: y + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * 190,
      vy: upVy - Math.random() * 110,
      size: 2.5 + Math.random() * 4.5,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 11,
      life: 0.8 + Math.random() * 0.8,
      maxLife: 1.4,
    });
  }
}

function updateShards(dt) {
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i];
    s.vy += 980 * dt;
    s.vx *= 1 - 0.9 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.spin * dt;
    s.life -= dt;
    if (s.life <= 0 || s.y > H + 30) shards.splice(i, 1);
  }
}

function drawShards() {
  if (!shards.length) return;
  for (let i = 0; i < shards.length; i++) {
    const s = shards[i];
    const alpha = Math.min(1, s.life * 1.8);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(182,226,252,0.92)' : 'rgba(240,250,255,0.95)';
    ctx.strokeStyle = 'rgba(120,182,232,0.85)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, -s.size);
    ctx.lineTo(s.size * 0.65, 0);
    ctx.lineTo(0, s.size * 0.85);
    ctx.lineTo(-s.size * 0.55, 0.15 * s.size);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function shovel(dt) {
  if (!pointer.inside) return;

  const speed = Math.hypot(pointer.vx, pointer.vy);
  if (speed < 30) return;

  const motion = Math.min(1, speed / 700);
  const radius = 40 + Math.min(speed, 2600) * 0.024;
  const brushHeight = radius * 1.15;

  // the drift along the bottom of the screen: the brush only reaches a little
  // way above the snow, so aiming away from it stops the shovelling
  const groundReach = 18 + brushHeight * 0.2;
  let removedTotal = biteField(
    depth,
    0,
    (i) => S.inSnowFactor(pointer.y, H - surfaceDepth(i), groundReach),
    { radius, speed, motion, hold, spawnYAt: (i) => H - surfaceDepth(i) + 6 }
  );

  // the snow sitting on top of the windows and desktop icons
  const ledgeReach = 14 + radius * 0.22;
  for (const ledge of ledges.values()) {
    if (!ledge.visible) continue;
    if (pointer.y < ledge.y - ledgeReach - 20 || pointer.y > ledge.y + 15) continue;
    if (pointer.y >= ledge.y - ledgeReach) {
      const bit = biteField(
        ledge.depth,
        ledge.x1,
        () => S.aboveFactor(pointer.y, ledge.y, ledgeReach),
        { radius, speed, motion, spawnYAt: () => ledge.y - 1 }
      );
      removedTotal += bit;
      if (bit > 1) {
        if ((ledge.freeze || 0) > 0.12 && Math.random() < 0.55) {
          shatterIce(pointer.x, ledge.y + 2, 3, -75);
        }
        ledge.freeze = Math.max(0, (ledge.freeze || 0) - 0.18);
      }
    }
    if (ledge.snowmanProgress > 0.05) {
      const sx = ledge.x1 + (ledge.x2 - ledge.x1) * ledge.snowmanT;
      if (Math.abs(pointer.x - sx) < radius * 0.8 && Math.abs(pointer.y - (ledge.y - 18)) < radius) {
        ledge.snowmanProgress = Math.max(0, ledge.snowmanProgress - 0.35);
        spawnPowder(sx, ledge.y - 14, pointer.vx * 0.2, -50 - Math.random() * 70, 1.4);
      }
    }
  }

  // a fast sweep through deep snow throws a cloud and cracks icy crust shards off the crest
  if (removedTotal > 25 && motion > 0.4 && Math.random() < 0.5) {
    const ci = S.clamp((pointer.x / COL_W) | 0, 0, cols - 1);
    const surface = H - surfaceDepth(ci);
    if (Math.random() < 0.55) shatterIce(pointer.x, surface + 3, 2, -110);
    for (let k = 0; k < 6; k++) {
      spawnPowder(
        pointer.x + (Math.random() - 0.5) * 40,
        surface,
        pointer.vx * 0.25 + (Math.random() - 0.5) * 160,
        -60 - Math.random() * 200,
        1 + Math.random() * 1.8
      );
    }
  }

  if (frostLevel > 0.25 && motion > 0.45 && Math.random() < 0.25) {
    shatterIce(pointer.x, pointer.y, 2, -60);
  }

  if (removedTotal > 3 && window.SnowSound) {
    window.SnowSound.playShovel(motion);
  }
  if (thawBoost > 0) thawBoost = 0; // the shovel is doing the work now
}

const WATERFALL_PALETTES = {
  aqua: {
    edge: 'rgba(110, 215, 255, 0.48)',
    core: 'rgba(186, 244, 255, 0.72)',
    foam: 'rgba(244, 253, 255, 0.9)',
    drop: '#88E8FF',
    steam: 'rgba(220, 246, 255, 0.6)',
  },
  warm: {
    edge: 'rgba(92, 224, 232, 0.48)',
    core: 'rgba(255, 224, 152, 0.7)',
    foam: 'rgba(255, 250, 234, 0.92)',
    drop: '#FFE08A',
    steam: 'rgba(255, 244, 224, 0.65)',
  },
  aurora: {
    edge: 'rgba(128, 178, 255, 0.48)',
    core: 'rgba(114, 245, 216, 0.72)',
    foam: 'rgba(224, 255, 248, 0.9)',
    drop: '#72EFDD',
    steam: 'rgba(205, 248, 255, 0.6)',
  },
};

let waterfallSplashHits = [];
let waterfallBottomY = 0;

function waterfallPalette() {
  return WATERFALL_PALETTES[settings.waterfallStyle] || WATERFALL_PALETTES.aqua;
}

/**
 * Waterfall cursor mode: pours a continuous fast-melting stream downward from
 * the cursor, washing away window snow, icicles, snowmen and bottom drifts.
 */
function applyWaterfall(dt) {
  waterfallSplashHits = [];
  if (!settings.enabled || !settings.waterfallMode || !pointer.inside) {
    if (window.SnowSound) window.SnowSound.setWaterfall(0);
    return;
  }

  const widthPx = S.clamp(Number(settings.waterfallWidth) || 90, 35, 220);
  const halfW = widthPx * 0.5;
  const power = S.clamp(Number(settings.waterfallPower) || 2.5, 1, 5);
  const pal = waterfallPalette();
  const cx = pointer.x;
  const cy = pointer.y;

  let removedTotal = 0;
  let iceCracked = false;

  // 1. Wash away snow, icicles and snowmen on intersecting windows/icons below cursor
  const hits = [];
  for (const ledge of ledges.values()) {
    if (!ledge.visible) continue;
    if (ledge.y < cy - 16) continue;
    if (ledge.x2 < cx - halfW || ledge.x1 > cx + halfW) continue;

    const x0 = Math.max(0, Math.floor((cx - halfW - ledge.x1) / COL_W));
    const x1 = Math.min(ledge.cols - 1, Math.ceil((cx + halfW - ledge.x1) / COL_W));
    let ledgeRemoved = 0;

    for (let i = x0; i <= x1; i++) {
      if (ledge.covered && ledge.covered[i]) continue;
      const colX = ledge.x1 + i * COL_W + COL_W * 0.5;
      const dx = Math.abs(colX - cx);
      if (dx > halfW) continue;
      const falloff = 0.35 + 0.65 * (1 - dx / halfW);
      const melt = Math.min(ledge.depth[i], power * 88 * falloff * dt);
      if (melt > 0) {
        ledge.depth[i] -= melt;
        ledgeRemoved += melt;
      }
    }

    if ((ledge.freeze || 0) > 0.04) {
      if (ledge.freeze > 0.14 && Math.random() < 0.45) {
        shatterIce(S.clamp(cx, ledge.x1, ledge.x2), ledge.y + 3, 2, -60);
        iceCracked = true;
      }
      ledge.freeze = Math.max(0, ledge.freeze - power * 1.45 * dt);
    }

    if (ledge.snowmanProgress > 0) {
      const sx = ledge.x1 + (ledge.x2 - ledge.x1) * ledge.snowmanT;
      if (Math.abs(sx - cx) <= halfW + 18) {
        ledge.snowmanProgress = Math.max(0, ledge.snowmanProgress - power * 1.8 * dt);
      }
    }

    if (ledgeRemoved > 0 || (ledge.freeze || 0) > 0.05) {
      removedTotal += ledgeRemoved;
      hits.push({
        x: S.clamp(cx, ledge.x1 + 12, ledge.x2 - 12),
        y: ledge.y,
        w: Math.min(halfW * 1.6, ledge.x2 - ledge.x1),
      });
    }
  }
  waterfallSplashHits = hits;

  // 2. Wash away accumulated bottom snow drift inside the cascade column
  const g0 = Math.max(0, Math.floor((cx - halfW) / COL_W));
  const g1 = Math.min(cols - 1, Math.ceil((cx + halfW) / COL_W));
  for (let i = g0; i <= g1; i++) {
    const colX = i * COL_W + COL_W * 0.5;
    const dx = Math.abs(colX - cx);
    if (dx > halfW) continue;
    const falloff = 0.3 + 0.7 * (1 - dx / halfW);
    const melt = Math.min(depth[i], power * 195 * falloff * dt);
    if (melt > 0.01) {
      depth[i] -= melt;
      hold[i] = 1;
      removedTotal += melt;
    }
  }

  const centerCol = S.clamp((cx / COL_W) | 0, 0, cols - 1);
  const surfY = Math.max(cy + 12, H - surfaceDepth(centerCol));
  waterfallBottomY = surfY;

  // 3. Melt screen frost vignette faster while cascade runs
  if (frostLevel > 0) frostLevel = Math.max(0, frostLevel - power * 0.35 * dt);
  if (idleFactor > 0) idleFactor = Math.max(0, idleFactor - power * 0.25 * dt);

  // 4. Spawn splashing water droplets and warm/cool mist at impact zones
  const hitCount = Math.min(4, 1 + (removedTotal > 4 ? 2 : 0) + (iceCracked ? 1 : 0));
  for (let k = 0; k < hitCount; k++) {
    const hitTarget = hits.length && Math.random() < 0.45 ? hits[Math.floor(Math.random() * hits.length)] : null;
    const sx = (hitTarget ? hitTarget.x : cx) + (Math.random() - 0.5) * halfW * 0.85;
    const sy = hitTarget ? hitTarget.y : surfY;
    const side = sx < cx ? -1 : 1;
    spawnPowder(
      sx,
      sy - 2,
      side * (35 + Math.random() * 95),
      -55 - Math.random() * (65 + power * 18),
      1.4 + Math.random() * 1.8,
      'water',
      pal.drop
    );
    if ((removedTotal > 2 || settings.waterfallStyle === 'warm') && Math.random() < 0.35) {
      spawnPowder(
        sx + (Math.random() - 0.5) * 18,
        sy - 6,
        (Math.random() - 0.5) * 32,
        -35 - Math.random() * 45,
        2.6 + Math.random() * 2.8,
        'steam',
        pal.steam
      );
    }
  }

  if (window.SnowSound) {
    const activeIntensity = S.clamp(0.28 + Math.min(0.72, removedTotal / 28), 0, 1);
    window.SnowSound.setWaterfall(activeIntensity);
  }
}

function drawWaterfall() {
  if (!settings.enabled || !settings.waterfallMode || !pointer.inside) return;

  const widthPx = S.clamp(Number(settings.waterfallWidth) || 90, 35, 220);
  const halfW = widthPx * 0.5;
  const pal = waterfallPalette();
  const cx = pointer.x;
  const cy = pointer.y;
  const botY = Math.max(cy + 16, waterfallBottomY || H);
  const height = botY - cy;

  ctx.save();

  // Main semi-transparent falling water column gradient
  const grad = ctx.createLinearGradient(cx, cy, cx, botY);
  grad.addColorStop(0, pal.foam);
  grad.addColorStop(0.18, pal.core);
  grad.addColorStop(0.85, pal.edge);
  grad.addColorStop(1, 'rgba(220, 248, 255, 0.22)');

  const sway = Math.sin(timeSec * 8.5) * 3.5;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx - halfW * 0.32, cy);
  ctx.quadraticCurveTo(cx - halfW * 0.65 + sway, cy + height * 0.45, cx - halfW * 0.88, botY);
  ctx.lineTo(cx + halfW * 0.88, botY);
  ctx.quadraticCurveTo(cx + halfW * 0.65 + sway, cy + height * 0.45, cx + halfW * 0.32, cy);
  ctx.closePath();
  ctx.fill();

  // Flowing inner vertical foam ribbons
  const strands = Math.max(4, Math.round(widthPx / 18));
  ctx.lineCap = 'round';
  for (let s = 0; s < strands; s++) {
    const frac = strands === 1 ? 0 : (s / (strands - 1)) * 2 - 1;
    const phase = s * 1.37;
    ctx.strokeStyle = s % 2 === 0 ? pal.foam : pal.core;
    ctx.lineWidth = s % 2 === 0 ? 2.1 : 1.4;
    ctx.globalAlpha = s % 2 === 0 ? 0.62 : 0.44;
    ctx.beginPath();
    const steps = 8;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const y = cy + height * t;
      const spread = 0.3 + 0.55 * t;
      const wave = Math.sin(t * 7 - timeSec * 18 + phase) * (2.5 + 3.5 * t);
      const x = cx + frac * halfW * spread + wave;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Top fountain crown at cursor
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = pal.foam;
  ctx.beginPath();
  ctx.ellipse(cx, cy, halfW * 0.38, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Splash foam rings where the waterfall hits ledges & drift
  const rings = [...waterfallSplashHits, { x: cx, y: botY, w: halfW * 1.4 }];
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    const pulse = 0.85 + 0.2 * Math.sin(timeSec * 16 + i);
    ctx.globalAlpha = 0.58;
    ctx.fillStyle = pal.foam;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.w * 0.55 * pulse, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

/**
 * One circular bite out of any snow field laid out in columns.
 * `surfaceAt(i)` is where the snow surface is at that column, which is what
 * decides whether the pointer is touching it at all.
 */
function biteField(field, originX, verticalAt, opts) {
  const { radius, speed, motion, spawnYAt } = opts;
  const holdField = opts.hold || null;
  const count = field.length;

  const x0 = Math.max(0, Math.floor((pointer.x - radius - originX) / COL_W));
  const x1 = Math.min(count - 1, Math.ceil((pointer.x + radius - originX) / COL_W));
  if (x1 < x0) return 0;

  let removedTotal = 0;

  for (let i = x0; i <= x1; i++) {
    const cx = originX + i * COL_W + COL_W / 2;
    const dx = Math.abs(cx - pointer.x);
    if (dx > radius) continue;

    const vertical = verticalAt(i);
    if (vertical <= 0) continue;

    const falloff = 1 - dx / radius;
    const removed = Math.min(field[i], S.bite(falloff, vertical, speed, motion));
    if (removed <= 0.05) continue;

    field[i] -= removed;
    if (holdField) holdField[i] = 1;
    removedTotal += removed;

    if (removed > 0.6 && Math.random() < 0.55) {
      const launch = 0.18 + motion * 0.45;
      const spawnY = spawnYAt ? spawnYAt(i) : pointer.y;
      spawnPowder(
        cx,
        Math.min(pointer.y, spawnY),
        pointer.vx * launch * (0.5 + Math.random()) + (Math.random() - 0.5) * 90,
        pointer.vy * launch * (0.5 + Math.random()) - 40 - Math.random() * 150,
        0.7 + Math.random() * 2.0
      );
    }
  }

  return removedTotal;
}

function updatePowder(dt) {
  if (settings.particlesEnabled === false) {
    powder.length = 0;
    return;
  }
  const style = settings.particlePhysics || 'floaty';
  const baseGrav = style === 'lively' ? 1100 : style === 'gentle' ? 170 : 380;
  const baseDrag = style === 'lively' ? 1.1 : style === 'gentle' ? 3.8 : 2.6;
  const wind = 6 * Math.sin(timeSec * 0.25);

  for (let i = powder.length - 1; i >= 0; i--) {
    const p = powder[i];
    const fromY = p.y;
    const isSpark = p.kind === 'spark';
    const isWater = p.kind === 'water';
    const isSteam = p.kind === 'steam';
    const isMist = !isSpark && !isWater && !isSteam && p.r < 1.3;
    const grav = isSteam
      ? -95
      : isWater
      ? 920
      : isSpark
      ? 55
      : isMist
      ? baseGrav * 0.55
      : baseGrav * (0.85 + p.r * 0.25);
    const drag = isSteam ? 2.2 : isWater ? 1.4 : isSpark ? 3.4 : isMist ? baseDrag * 1.3 : baseDrag;

    p.vy += grav * dt;
    p.vx += ((isWater || isSteam ? 0 : wind * (isMist ? 0.8 : 0.3)) - p.vx * drag) * dt;
    if (isMist || isSpark || isSteam) {
      p.x += Math.sin(timeSec * 3.8 + p.phase) * 18 * dt;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;

    // thrown snow lands on a window top on its way down (water/steam/spark never add snow)
    if (!isSpark && !isWater && !isSteam && p.vy > 0) {
      const ledge = ledgeBetween(p.x, fromY, p.y);
      if (ledge) {
        const ci = S.clamp(((p.x - ledge.x1) / COL_W) | 0, 0, ledge.cols - 1);
        ledge.depth[ci] = Math.min(ledge.maxHeight, ledge.depth[ci] + p.r * 0.4);
        if (p.r >= 1.8 && style !== 'gentle') {
          for (let m = 0; m < 2; m++) {
            spawnPowder(p.x, ledge.y - 2, (Math.random() - 0.5) * 65, -25 - Math.random() * 45, 0.85);
          }
        }
        powder.splice(i, 1);
        continue;
      }
    }

    const ci = p.x <= 0 ? 0 : p.x >= W ? cols - 1 : (p.x / COL_W) | 0;
    const surface = H - surfaceDepth(ci);
    if (!isSpark && !isWater && !isSteam && p.y >= surface && p.vy > 0) {
      S.deposit(depth, ci, p.r * 0.5, H * 0.995);
      powder.splice(i, 1);
      continue;
    }
    if (p.life <= 0 || p.y > H + 60) powder.splice(i, 1);
  }
}

/* -------------------------------------------------------------------- idle */

function updateIdle(dt) {
  const target = S.idleRamp(idleSec, settings.idleDelaySec, settings.growSeconds, settings.snowDay);
  const k = target > idleFactor ? 0.55 : 2.4;
  idleFactor += (target - idleFactor) * Math.min(1, k * dt);
  if (idleFactor < 0.0015) idleFactor = 0;

  const frostDelay = Math.min(12, settings.idleDelaySec || 20);
  const frostTarget = settings.idleSigns
    ? S.clamp((idleSec - frostDelay) / Math.max(45, (settings.growSeconds || 210) * 0.45), 0, 1)
    : 0;
  const fk = frostTarget > frostLevel ? 0.65 : 2.6;
  frostLevel += (frostTarget - frostLevel) * Math.min(1, fk * dt);
  if (frostLevel < 0.0015) frostLevel = 0;

  if (idleFactor > 0.42) hadSnowDay = true;

  if (hadSnowDay && target <= 0.001 && settings.thawOnReturn) {
    hadSnowDay = false;
    thawBoost = Math.max(thawBoost, 46);
  }
}

/* ------------------------------------------------------------------ render */

function computeSmoothSurface() {
  for (let i = 0; i < cols; i++) {
    const d0 = surfaceDepth(i > 1 ? i - 2 : 0);
    const d1 = surfaceDepth(i > 0 ? i - 1 : 0);
    const d2 = surfaceDepth(i);
    const d3 = surfaceDepth(i + 1 < cols ? i + 1 : cols - 1);
    const d4 = surfaceDepth(i + 2 < cols ? i + 2 : cols - 1);
    smoothDepth[i] = (d0 + 2 * d1 + 3 * d2 + 2 * d3 + d4) / 9;
  }
}

function crestPath(offsetY) {
  ctx.beginPath();
  let prevX = -COL_W * 2;
  let prevY = H - smoothDepth[0] + offsetY;
  ctx.moveTo(prevX, prevY);
  for (let i = 0; i < cols; i += 2) {
    const x = i * COL_W + COL_W / 2;
    const y = H - smoothDepth[i] + offsetY;
    const mx = (prevX + x) / 2;
    const my = (prevY + y) / 2;
    ctx.quadraticCurveTo(prevX, prevY, mx, my);
    prevX = x;
    prevY = y;
  }
  ctx.lineTo(W + COL_W * 2, H - smoothDepth[cols - 1] + offsetY);
}

function driftPath(offsetY) {
  crestPath(offsetY);
  ctx.lineTo(W + COL_W * 2, H + COL_W * 2);
  ctx.lineTo(-COL_W * 2, H + COL_W * 2);
  ctx.closePath();
}

/** Organic wavy white upper contour inside the bottom snow drift (zero parallel lines). */
function wavyUpperDriftPath() {
  crestPath(0);
  let prevX = W + COL_W * 2;
  let prevY = H - smoothDepth[cols - 1] * 0.35;
  for (let i = cols - 1; i >= 0; i -= 3) {
    const x = i * COL_W + COL_W / 2;
    const d = smoothDepth[i];
    const wave =
      0.5 +
      0.26 * Math.sin(x * 0.0085 + 0.6) +
      0.16 * Math.cos(x * 0.019 + 1.9) +
      0.08 * Math.sin(x * 0.037);
    const blueBand = Math.min(d * 0.48, 22 + wave * Math.min(95, d * 0.32));
    const y = H - blueBand;
    const mx = (prevX + x) / 2;
    const my = (prevY + y) / 2;
    ctx.quadraticCurveTo(prevX, prevY, mx, my);
    prevX = x;
    prevY = y;
  }
  ctx.lineTo(-COL_W * 2, H);
  ctx.closePath();
}

function drawDrift() {
  computeSmoothSurface();

  // Soft shadow cast onto the desktop above the drift
  ctx.save();
  driftPath(-7);
  ctx.fillStyle = 'rgba(18,52,102,0.12)';
  ctx.fill();
  ctx.restore();

  // Base icy-blue snow mass
  driftPath(0);
  ctx.fillStyle = driftGradient;
  ctx.fill();

  // Wavy cel-shaded white upper mass clipped inside the drift (no stacked parallel lines)
  ctx.save();
  driftPath(0);
  ctx.clip();
  wavyUpperDriftPath();
  ctx.fillStyle = driftWhiteGradient;
  ctx.fill();

  // Subtle stipple & sparkle dots inside the snow drift
  for (let i = 0; i < sparkles.length; i++) {
    const s = sparkles[i];
    const d = surfaceDepth(s.col) || 0;
    if (d < 16) continue;
    const y = H - d * (1 - s.drop);
    if (y < H - d + 6 || y > H) continue;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(timeSec * s.speed + s.phase));
    ctx.globalAlpha = tw * 0.55;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(145,200,238,0.85)' : 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(s.col * COL_W + COL_W / 2 + s.drop * 4, y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Single clean icy-blue rim along the outer crest
  crestPath(0);
  ctx.strokeStyle = 'rgba(128,184,232,0.88)';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawCornerFrost(cx, cy, sx, sy, strength) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sx, sy);
  ctx.strokeStyle = `rgba(148,210,250,${Math.min(0.85, 0.62 * strength)})`;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  const reach = 210 * Math.min(1.35, strength);
  for (let a = 0; a < 6; a++) {
    const ang = 0.12 + a * 0.27;
    const len = reach * (0.62 + (a % 2) * 0.38);
    const ex = Math.cos(ang) * len;
    const ey = Math.sin(ang) * len;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ex, ey);
    for (let f = 0.28; f <= 0.88; f += 0.2) {
      const bx = ex * f;
      const by = ey * f;
      const fl = len * 0.22 * (1 - f * 0.35);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(ang + 0.55) * fl, by + Math.sin(ang + 0.55) * fl);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(ang - 0.55) * fl, by + Math.sin(ang - 0.55) * fl);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawHaze() {
  if (!settings.idleSigns) return;
  const scale = S.clamp((Number(settings.freezeIntensity) ?? 70) / 100, 0, 1.5);
  const strength = Math.max(idleFactor, frostLevel) * scale;
  if (strength <= 0.01) return;

  // Noticeable wintry fade / desaturation mist after prolonged stillness
  ctx.fillStyle = `rgba(218,236,252,${Math.min(0.42, 0.28 * strength)})`;
  ctx.fillRect(0, 0, W, H);

  // Strong frosted ice vignette closing in from the perimeter
  const vignette = ctx.createRadialGradient(
    W * 0.5,
    H * 0.5,
    Math.min(W, H) * 0.2,
    W * 0.5,
    H * 0.5,
    Math.max(W, H) * 0.72
  );
  vignette.addColorStop(0, 'rgba(214,240,255,0)');
  vignette.addColorStop(0.62, `rgba(176,220,250,${Math.min(0.36, 0.24 * strength)})`);
  vignette.addColorStop(1, `rgba(240,249,255,${Math.min(0.76, 0.58 * strength)})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  // Frost crystals creeping inward from all four corners
  if (strength > 0.12) {
    drawCornerFrost(0, 0, 1, 1, strength);
    drawCornerFrost(W, 0, -1, 1, strength);
    drawCornerFrost(0, H, 1, -1, strength);
    drawCornerFrost(W, H, -1, -1, strength);
  }
}

function drawParticles(list, useRadius) {
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (useRadius && p.kind === 'spark') {
      const tw = 0.5 + 0.5 * Math.sin(timeSec * 8 + p.phase);
      ctx.globalAlpha = Math.min(1, p.a * Math.min(1, p.life * 1.5)) * tw;
      ctx.fillStyle = p.color || '#FFD166';
      const s = p.r * 2.1;
      ctx.fillRect(p.x - s * 0.5, p.y - s * 0.5, s, s);
      continue;
    }
    if (useRadius && (p.kind === 'water' || p.kind === 'steam')) {
      ctx.globalAlpha = Math.min(1, p.a * Math.min(1, p.life * 1.8));
      ctx.fillStyle = p.color || (p.kind === 'water' ? '#88E8FF' : 'rgba(220,246,255,0.6)');
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    const sprite = sprites[p.tier != null ? p.tier : p.r > 2.2 ? 3 : p.r > 1.4 ? 2 : 1];
    ctx.globalAlpha = useRadius ? Math.min(1, p.a * Math.min(1, p.life * 1.6)) : p.alpha;
    const size = sprite.size * (useRadius ? 0.7 + p.r * 0.25 : 1.05);
    ctx.drawImage(sprite.canvas, p.x - size / 2, p.y - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
}

function plowCarve(bladeX, surfaceY, shaveRatio, dt) {
  if (!(shaveRatio > 0)) {
    if (Math.random() < 0.14) {
      spawnPowder(bladeX, surfaceY - 4, 24 + Math.random() * 32, -26 - Math.random() * 40, 0.85);
    }
    return;
  }

  const driftScale = S.clamp((Number(settings.driftAmount) || 75) / 100, 0.1, 1.5);
  const minHill = S.normalCapFor(H) * driftScale * 0.62;
  const x0 = Math.max(0, Math.floor((bladeX - 20) / COL_W));
  const x1 = Math.min(cols - 1, Math.ceil((bladeX + 14) / COL_W));
  let carved = 0;

  for (let i = x0; i <= x1; i++) {
    const excess = depth[i] - minHill;
    if (excess <= 0) continue;
    const maxAllowedBite = excess * (0.28 * shaveRatio);
    const bite = Math.min(maxAllowedBite, (8 + 28 * shaveRatio) * dt);
    if (bite <= 0.02) continue;
    depth[i] -= bite;
    hold[i] = 0.45;
    carved += bite;
  }

  if (carved > 0.35 && Math.random() < 0.45) {
    spawnPowder(
      bladeX + (Math.random() - 0.3) * 14,
      surfaceY - 3,
      40 + Math.random() * 65,
      -50 - Math.random() * 85,
      1.0 + Math.random() * 1.2
    );
  }
}

/* -------------------------------------------------------------------- loop */

function getUncoveredRanges(ledge) {
  const ranges = [];
  let inRange = false;
  let startCol = 0;
  for (let i = 0; i < ledge.cols; i++) {
    const cov = ledge.covered && ledge.covered[i];
    if (!cov && !inRange) {
      inRange = true;
      startCol = i;
    } else if (cov && inRange) {
      inRange = false;
      const rx1 = ledge.x1 + startCol * COL_W;
      const rx2 = ledge.x1 + i * COL_W;
      if (rx2 - rx1 >= 34) ranges.push({ x1: rx1, x2: rx2 });
    }
  }
  if (inRange) {
    const rx1 = ledge.x1 + startCol * COL_W;
    const rx2 = ledge.x2;
    if (rx2 - rx1 >= 34) ranges.push({ x1: rx1, x2: rx2 });
  }
  return ranges;
}

function frame(ts) {
  if (!lastFrame) lastFrame = ts;
  let dt = (ts - lastFrame) / 1000;
  lastFrame = ts;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  timeSec += dt;

  if (settings.enabled) {
    updateIdle(dt);
    updateHeight(dt);
    updateLedges(dt);
    updateFlakes(dt);
    shovel(dt);
    applyWaterfall(dt);
    updatePowder(dt);
    updateShards(dt);
  } else {
    if (flakes.length) flakes.length = 0;
    if (window.SnowSound) window.SnowSound.setWaterfall(0);
  }

  ctx.clearRect(0, 0, W, H);
  if (settings.enabled) {
    drawHaze();
    drawDrift();
    drawLedges();
    drawWaterfall();
    drawParticles(flakes, false);
    drawParticles(powder, true);
    drawShards();
  }

  if (window.SnowAtmosphere) {
    const driftScale = S.clamp((Number(settings.driftAmount) || 75) / 100, 0.1, 1.5);
    const trigger = S.normalCapFor(H) * driftScale * (S.clamp(Number(settings.plowThreshold) || 65, 20, 100) / 100);
    const needPlow = settings.plowAutoClear !== false && S.meanDepth(depth) > trigger;
    const ledgesList = [];
    for (const ledge of ledges.values()) {
      if (!ledge.visible || ledge.kind !== 'window') continue;
      const uncoveredRanges = getUncoveredRanges(ledge);
      if (!uncoveredRanges.length) continue;
      ledgesList.push({
        id: ledge.id,
        x1: ledge.x1,
        x2: ledge.x2,
        y: ledge.y,
        stillSec: ledge.stillSec || 0,
        uncoveredRanges,
      });
    }
    window.SnowAtmosphere.update({
      dt,
      W,
      H,
      enabled: settings.enabled && settings.atmosphereEnabled !== false,
      speed: S.clamp(Number(settings.atmosphereSpeed) || 0.55, 0.2, 2.0),
      frostLevel: settings.idleSigns ? Math.max(idleFactor, frostLevel) : 0,
      needPlow,
      surfaceAtX: (x) => surfaceDepth(S.clamp((x / COL_W) | 0, 0, cols - 1)),
      onPlowPass: (px, py, shaveRatio) => plowCarve(px, py, shaveRatio, dt),
      ledgesList,
      onCannonShot: (cx, cy) => {
        spawnPowder(cx, cy, 110 + Math.random() * 80, -140 - Math.random() * 80, 2.0);
        if (window.SnowSound) window.SnowSound.playCannon();
      },
      onWalkerLand: (lx, ly) => {
        for (let k = 0; k < 6; k++) {
          spawnPowder(lx + (Math.random() - 0.5) * 18, ly - 2, (Math.random() - 0.5) * 70, -30 - Math.random() * 55, 1.1);
        }
        if (window.SnowSound) window.SnowSound.playSnowLand();
      },
      onSleighTrail: (sx, sy) => {
        spawnPowder(sx + (Math.random() - 0.5) * 10, sy, (Math.random() - 0.5) * 26, -6 + Math.random() * 20, 0.95 + Math.random() * 0.65, 'spark');
      },
      onSleighEvent: (evt) => {
        if (window.SnowSound) {
          window.SnowSound.playSleighBells(evt === 'land' ? 0.65 : 1.0);
        }
      },
    });
  }

  if (window.SnowSound) {
    window.SnowSound.update(dt, settings, settings.idleSigns ? Math.max(idleFactor, frostLevel) : 0);
  }

  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ bridge */

function applySettings(next) {
  settings = { ...DEFAULTS, ...next };
  intensityMul = INTENSITY_MUL[settings.intensity] || 1;
  speedMul = S.clamp(Number(settings.fallSpeed) || 1, 0.3, 3);
  windowSnowOn = settings.windowSnow !== false || settings.iconSnow !== false;
  if (!settings.windowSnow && !settings.iconSnow) ledges.clear();
  else if (windowRects.length) setWindows(windowRects);
  if (!settings.enabled) {
    depth.fill(0);
    ledges.clear();
    powder.length = 0;
    shards.length = 0;
    flakes.length = 0;
    idleFactor = 0;
    frostLevel = 0;
  }
}

function handleTick(data) {
  const now = performance.now();
  const wasInside = pointer.inside;
  pointer.inside = !!data.inside;
  idleSec = data.idleSec || 0;

  if (pointer.inside) {
    const dt = pointer.last ? Math.max(0.008, (now - pointer.last) / 1000) : 0.033;
    const nx = data.x;
    const ny = data.y;
    if (!wasInside) {
      pointer.x = nx;
      pointer.y = ny;
      pointer.vx = 0;
      pointer.vy = 0;
    } else {
      const vx = (nx - pointer.x) / dt;
      const vy = (ny - pointer.y) / dt;
      if (Math.abs(vx) < 12000 && Math.abs(vy) < 12000) {
        pointer.vx = pointer.vx * 0.55 + vx * 0.45;
        pointer.vy = pointer.vy * 0.55 + vy * 0.45;
      } else {
        pointer.vx = 0;
        pointer.vy = 0;
      }
      pointer.x = nx;
      pointer.y = ny;
    }
    pointer.last = now;
  } else {
    pointer.vx = 0;
    pointer.vy = 0;
    pointer.last = 0;
  }

  if (data.demo && !demoStarted) {
    demoStarted = true;
    demoFill();
  }
}

function demoFill() {
  const h = H * 0.5;
  for (let i = 0; i < cols; i++) depth[i] = h * (0.7 + noise[i] * 0.55);
  S.slump(depth, TALUS, 6);
  idleFactor = 1;
  frostLevel = 1;
  hadSnowDay = true;
}

/** The system strip at the top of this display (the menu bar). Snow stays out. */
function setDisplayInfo(data) {
  if (window.SnowSound && data && typeof data.primary === 'boolean') {
    window.SnowSound.setPrimary(data.primary);
  }
  const inset = Number(data && data.topInset);
  const next = Number.isFinite(inset) && inset > 0 ? inset : 0;
  if (next === topInset) return;
  topInset = next;
  ledges.clear(); // they are rebuilt from the next window list
}

function clearAll() {
  clearSpeed = 1.6;
  powder.length = 0;
}

window.snowscreen.onSettings(applySettings);
window.snowscreen.onTick(handleTick);
window.snowscreen.onWindows(setWindows);
window.snowscreen.onDisplay(setDisplayInfo);
window.snowscreen.onCommand((name) => {
  if (name === 'clear') clearAll();
  if (name === 'demo') {
    demoStarted = true;
    demoFill();
  }
  if (name === 'pauseAudio' && window.SnowSound) window.SnowSound.setPaused(true);
  if (name === 'resumeAudio' && window.SnowSound) window.SnowSound.setPaused(false);
  if (name === 'waterfall') settings.waterfallMode = !settings.waterfallMode;
});

window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) lastFrame = 0;
});

buildSprites();
resize();
requestAnimationFrame(frame);

// Test hook: lets a headless harness drive and inspect the simulation.
if (window.SNOWSCREEN_DEBUG) {
  window.__snow = {
    depth: () => depth,
    surface: (i) => surfaceDepth(i),
    powder: () => powder,
    flakes: () => flakes,
    ledges: () => ledges,
    state: () => ({ cols, idleFactor, settings, pointer }),
  };
}
