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
  snowDay: true,
  thawOnReturn: true,
  melt: false,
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
let noise = new Float32Array(1);
let room = new Float32Array(1);
// 0..1 per column: freshly shovelled snow that keeps its shape while it settles
let hold = new Float32Array(1);

let sprites = [];
let flakes = [];
let powder = [];
let sparkles = [];
let driftGradient = null;

// Snow that settles on the top edge of other apps' windows.
const LEDGE_MAX = 15; // px a window top can hold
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
  driftGradient = ctx.createLinearGradient(0, H * 0.4, 0, H);
  driftGradient.addColorStop(0, 'rgba(255,255,255,0.99)');
  driftGradient.addColorStop(0.5, 'rgba(249,252,255,1)');
  driftGradient.addColorStop(1, 'rgba(222,234,252,1)');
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

  const wind =
    (9 + 7 * Math.sin(timeSec * 0.19) + 4 * Math.sin(timeSec * 0.61 + 1.7)) *
    (1 + idleFactor * 1.6);
  const fallMul = (1 + idleFactor * 1.1) * speedMul;

  for (let i = 0; i < flakes.length; i++) {
    const f = flakes[i];
    const fromY = f.y;
    f.y += f.vy * fallMul * dt;
    f.x += (wind * f.drag + Math.sin(timeSec * f.swayFreq + f.phase) * f.swayAmp) * dt;

    if (f.x < -80) f.x += W + 160;
    else if (f.x > W + 80) f.x -= W + 160;

    if (f.y > 0) {
      // a window top between here and there catches it first
      const ledge = ledgeBetween(f.x, fromY, f.y);
      if (ledge) {
        const ci = S.clamp(((f.x - ledge.x1) / COL_W) | 0, 0, ledge.cols - 1);
        ledge.depth[ci] = Math.min(
          ledge.maxHeight,
          ledge.depth[ci] + f.r * 0.5 * (1 + idleFactor * 1.5)
        );
        respawnFlake(f);
        continue;
      }

      const ci = f.x <= 0 ? 0 : f.x >= W ? cols - 1 : (f.x / COL_W) | 0;
      const surface = H - surfaceDepth(ci);
      if (f.y >= surface) {
        S.deposit(depth, ci, f.r * 0.55 * (0.6 + Math.random() * 0.9), H * 0.995);
        respawnFlake(f);
      }
    }
  }
}

/* ------------------------------------------------------------------ height */

function updateHeight(dt) {
  const normalCap = S.normalCapFor(H);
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

function resampleLedge(ledge, cols) {
  const next = new Float32Array(cols);
  for (let i = 0; i < cols; i++) {
    const source = Math.min(ledge.cols - 1, Math.floor((i * ledge.cols) / cols));
    next[i] = ledge.depth[source] || 0;
  }
  ledge.depth = next;
  ledge.cols = cols;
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
  if (!windowSnowOn || !Array.isArray(list)) {
    if (ledges.size) ledges.clear();
    windowRects = [];
    return;
  }

  windowRects = list;
  const now = performance.now();
  const seen = new Set();

  for (const w of list) {
    const x1 = Math.max(-COL_W, w.x);
    const x2 = Math.min(W + COL_W, w.x + w.w);
    if (x2 - x1 < 80) continue;
    if (w.y < 2 || w.y > H - 6) continue; // off the top or the bottom

    // Snow may only settle where it can sit without touching the menu bar
    // (clock, Wi-Fi, battery). A window that fills the screen height is pinned
    // against the bar by definition, so it needs a lot of room before we let
    // anything settle on it — in practice it never does.
    const room = w.y - topInset - 2;
    const fullHeight = w.h >= H * 0.85;
    if (room < (fullHeight ? LEDGE_FULL_HEIGHT_ROOM : LEDGE_HEADROOM)) continue;
    seen.add(w.id);

    const cols = Math.max(2, Math.ceil((x2 - x1) / COL_W));
    const ledge = ledges.get(w.id);

    if (!ledge) {
      ledges.set(w.id, {
        id: w.id,
        z: Number.isFinite(w.z) ? w.z : ledges.size,
        x1,
        x2,
        y: w.y,
        cols,
        depth: new Float32Array(cols),
        prevX: x1,
        prevY: w.y,
        at: now,
        seenAt: now,
        grad: null,
        gradY: -1,
        visible: true,
        maxHeight: Math.min(LEDGE_MAX, room),
      });
      continue;
    }

    const dt = Math.max(0.008, (now - ledge.at) / 1000);
    const moved = Math.hypot(x1 - ledge.prevX, w.y - ledge.prevY);
    if (moved > 2 && moved / dt > LEDGE_SHED_SPEED) shedLedge(ledge);

    ledge.x1 = x1;
    ledge.x2 = x2;
    ledge.y = w.y;
    ledge.z = Number.isFinite(w.z) ? w.z : ledge.z;
    ledge.maxHeight = Math.min(LEDGE_MAX, room);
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
      // a window we stopped hearing about entirely: drop it quietly
      ledges.delete(id);
    }
  }

  // A window that is covered by a window in front of it keeps no visible snow.
  for (const ledge of ledges.values()) computeVisibility(ledge);
}

/**
 * Column by column: is this part of the window's top edge in front of every
 * other window (and therefore able to hold visible snow)?
 */
function computeVisibility(ledge) {
  const covered = new Uint8Array(ledge.cols);

  for (let i = 0; i < windowRects.length; i++) {
    const w = windowRects[i];
    if (w.id === ledge.id) continue;
    if (w.z >= ledge.z) continue; // it is behind this window
    if (w.y > ledge.y || w.y + w.h <= ledge.y) continue; // not at this height

    const from = Math.max(0, Math.floor((w.x - ledge.x1) / COL_W));
    const to = Math.min(ledge.cols - 1, Math.ceil((w.x + w.w - ledge.x1) / COL_W));
    for (let c = from; c <= to; c++) covered[c] = 1;
  }

  ledge.covered = covered;
  let anyVisible = false;
  for (let i = 0; i < ledge.cols; i++) {
    if (!covered[i]) {
      anyVisible = true;
      break;
    }
  }
  ledge.visible = anyVisible;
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

function drawLedges() {
  if (!ledges.size) return;

  for (const ledge of ledges.values()) {
    const span = ledge.x2 - ledge.x1;
    if (span < 40) continue;
    if (!ledge.visible) continue;

    let peak = 0;
    for (let i = 0; i < ledge.cols; i++) if (ledge.depth[i] > peak) peak = ledge.depth[i];
    if (peak < 0.4) continue;

    if (!ledge.grad || ledge.gradY !== ledge.y || ledge.gradMax !== ledge.maxHeight) {
      const grad = ctx.createLinearGradient(0, ledge.y - ledge.maxHeight, 0, ledge.y);
      grad.addColorStop(0, 'rgba(255,255,255,0.98)');
      grad.addColorStop(1, 'rgba(226,238,252,1)');
      ledge.grad = grad;
      ledge.gradY = ledge.y;
      ledge.gradMax = ledge.maxHeight;
    }

    const steps = Math.min(ledge.cols, 180);
    const taper = Math.min(span * 0.06, 14);

    ctx.beginPath();
    ctx.moveTo(ledge.x1, ledge.y + 2);
    let prevX = ledge.x1;
    let prevY = ledge.y;

    for (let i = 0; i < steps; i++) {
      const t = steps === 1 ? 0 : i / (steps - 1);
      const x = ledge.x1 + t * span;
      const ci = Math.min(ledge.cols - 1, Math.round(t * (ledge.cols - 1)));
      const edge = Math.min(1, (t * span) / taper, ((1 - t) * span) / taper);
      const hidden = ledge.covered && ledge.covered[ci];
      const h = hidden
        ? 0
        : Math.min(ledge.maxHeight, Math.max(0, ledge.depth[ci])) *
          (0.2 + 0.8 * Math.max(0, edge));
      const y = ledge.y - h;
      const mx = (prevX + x) / 2;
      const my = (prevY + y) / 2;
      ctx.quadraticCurveTo(prevX, prevY, mx, my);
      prevX = x;
      prevY = y;
    }

    ctx.lineTo(ledge.x2, ledge.y + 2);
    ctx.closePath();

    // a shadow along the window edge, so the snow looks attached to it
    ctx.save();
    ctx.shadowColor = 'rgba(26,44,74,0.45)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = ledge.grad;
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function spawnPowder(x, y, vx, vy, r) {
  if (powder.length >= MAX_POWDER) return;
  powder.push({ x, y, vx, vy, r, life: 1.2 + Math.random() * 1.1, a: 0.55 + Math.random() * 0.45 });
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

  // the snow sitting on top of the windows: the pointer has to be at the edge
  const ledgeReach = 12 + radius * 0.2;
  for (const ledge of ledges.values()) {
    if (!ledge.visible) continue;
    if (pointer.y < ledge.y - ledgeReach || pointer.y > ledge.y + 8) continue;
    removedTotal += biteField(
      ledge.depth,
      ledge.x1,
      () => S.aboveFactor(pointer.y, ledge.y - 3, ledgeReach),
      { radius, speed, motion, spawnYAt: () => ledge.y - 1 }
    );
  }

  // a fast sweep through deep snow throws a cloud off the crest
  if (removedTotal > 40 && motion > 0.5 && Math.random() < 0.5) {
    const ci = S.clamp((pointer.x / COL_W) | 0, 0, cols - 1);
    const surface = H - surfaceDepth(ci);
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

  if (thawBoost > 0) thawBoost = 0; // the shovel is doing the work now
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
  for (let i = powder.length - 1; i >= 0; i--) {
    const p = powder[i];
    const fromY = p.y;
    p.vy += 1500 * dt;
    p.vx *= 1 - 1.6 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;

    // thrown snow lands on a window top on its way down
    if (p.vy > 0) {
      const ledge = ledgeBetween(p.x, fromY, p.y);
      if (ledge) {
        const ci = S.clamp(((p.x - ledge.x1) / COL_W) | 0, 0, ledge.cols - 1);
        ledge.depth[ci] = Math.min(ledge.maxHeight, ledge.depth[ci] + p.r * 0.4);
        powder.splice(i, 1);
        continue;
      }
    }

    const ci = p.x <= 0 ? 0 : p.x >= W ? cols - 1 : (p.x / COL_W) | 0;
    const surface = H - surfaceDepth(ci);
    if (p.y >= surface && p.vy > 0) {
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

  if (idleFactor > 0.42) hadSnowDay = true;

  if (hadSnowDay && target <= 0.001 && settings.thawOnReturn) {
    hadSnowDay = false;
    thawBoost = Math.max(thawBoost, 46);
  }
}

/* ------------------------------------------------------------------ render */

function crestPath(offsetY) {
  ctx.beginPath();
  let prevX = -COL_W * 2;
  let prevY = H - surfaceDepth(0) + offsetY;
  ctx.moveTo(prevX, prevY);
  for (let i = 0; i < cols; i++) {
    const x = i * COL_W + COL_W / 2;
    const y = H - surfaceDepth(i) + offsetY;
    const mx = (prevX + x) / 2;
    const my = (prevY + y) / 2;
    ctx.quadraticCurveTo(prevX, prevY, mx, my);
    prevX = x;
    prevY = y;
  }
  ctx.lineTo(W + COL_W * 2, prevY);
}

function driftPath(offsetY) {
  crestPath(offsetY);
  ctx.lineTo(W + COL_W * 2, H + COL_W * 2);
  ctx.lineTo(-COL_W * 2, H + COL_W * 2);
  ctx.closePath();
}

function drawDrift() {
  // the shadow the bank casts on the screen above it
  ctx.save();
  driftPath(-9);
  ctx.fillStyle = 'rgba(120,155,215,0.10)';
  ctx.fill();
  ctx.restore();

  // the snow body
  driftPath(0);
  ctx.fillStyle = driftGradient;
  ctx.fill();

  // rounded, shaded crest: a wide soft stroke clipped inside the bank
  ctx.save();
  driftPath(0);
  ctx.clip();
  crestPath(0);
  ctx.strokeStyle = 'rgba(150,180,225,0.30)';
  ctx.lineWidth = 30;
  ctx.lineJoin = 'round';
  ctx.stroke();
  crestPath(0);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.restore();

  // crisp highlight on the very edge
  crestPath(0);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // sparkle specks inside the snow
  for (let i = 0; i < sparkles.length; i++) {
    const s = sparkles[i];
    const d = surfaceDepth(s.col) || 0;
    if (d < 18) continue;
    const y = H - d * (1 - s.drop);
    if (y < H - d + 6 || y > H) continue;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(timeSec * s.speed + s.phase));
    ctx.globalAlpha = tw * 0.55;
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(s.col * COL_W + COL_W / 2 + s.drop * 4, y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHaze() {
  if (idleFactor <= 0.01) return;
  ctx.fillStyle = `rgba(236,243,255,${0.18 * idleFactor})`;
  ctx.fillRect(0, 0, W, H);

  const vignette = ctx.createRadialGradient(
    W * 0.5,
    H * 0.5,
    Math.min(W, H) * 0.22,
    W * 0.5,
    H * 0.5,
    Math.max(W, H) * 0.8
  );
  vignette.addColorStop(0, 'rgba(255,255,255,0)');
  vignette.addColorStop(1, `rgba(255,255,255,${0.42 * idleFactor})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
}

function drawParticles(list, useRadius) {
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const sprite = sprites[p.tier != null ? p.tier : p.r > 2.2 ? 3 : p.r > 1.4 ? 2 : 1];
    ctx.globalAlpha = useRadius ? Math.min(1, p.a * Math.min(1, p.life * 1.6)) : p.alpha;
    const size = sprite.size * (useRadius ? 0.7 + p.r * 0.25 : 1.05);
    ctx.drawImage(sprite.canvas, p.x - size / 2, p.y - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
}

/* -------------------------------------------------------------------- loop */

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
    updateFlakes(dt);
    shovel(dt);
    updatePowder(dt);
  } else if (flakes.length) {
    flakes.length = 0;
  }

  ctx.clearRect(0, 0, W, H);
  if (settings.enabled) {
    drawHaze();
    drawDrift();
    drawLedges();
    drawParticles(flakes, false);
    drawParticles(powder, true);
  }

  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ bridge */

function applySettings(next) {
  settings = { ...DEFAULTS, ...next };
  intensityMul = INTENSITY_MUL[settings.intensity] || 1;
  speedMul = S.clamp(Number(settings.fallSpeed) || 1, 0.3, 3);
  windowSnowOn = settings.windowSnow !== false;
  if (!windowSnowOn) ledges.clear();
  if (!settings.enabled) {
    depth.fill(0);
    ledges.clear();
    powder.length = 0;
    flakes.length = 0;
    idleFactor = 0;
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
  hadSnowDay = true;
}

/** The system strip at the top of this display (the menu bar). Snow stays out. */
function setDisplayInfo(data) {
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
