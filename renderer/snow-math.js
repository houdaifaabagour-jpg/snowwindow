'use strict';

/* Pure snow-field maths, shared by the renderer and the tests.
 * No DOM, no Electron: everything here takes and returns plain numbers/arrays. */

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SnowMath = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  /** Smooth 1D "value noise": big rolling lumps with a little texture. */
  function smoothNoise(cols, seed = Math.random() * 1000) {
    const out = new Float32Array(cols);
    const a = seed;
    const b = seed * 1.7 + 2.3;
    const c = seed * 2.9 + 5.1;
    for (let i = 0; i < cols; i++) {
      const v =
        0.5 +
        0.26 * Math.sin(i * 0.021 + a) +
        0.16 * Math.sin(i * 0.057 + b) +
        0.09 * Math.sin(i * 0.19 + c);
      out[i] = clamp(v, 0, 1);
    }
    return out;
  }

  /** Height cap for the drift: a modest bank normally, a burial while away. */
  function capFor(height, idleFactor, normalCap) {
    const buried = height * 0.985;
    return normalCap + (buried - normalCap) * clamp(idleFactor, 0, 1);
  }

  function normalCapFor(height) {
    return Math.max(46, Math.min(height * 0.13, 150));
  }

  /**
   * One growth tick. Columns fill fastest when empty and slow down as they
   * approach the cap, which keeps the drift from ever overshooting it.
   */
  function growStep(depth, noise, room, grow, cap, dt) {
    const cols = depth.length;
    if (!(grow > 0) || !(dt > 0)) return 0;
    let added = 0;
    for (let i = 0; i < cols; i++) {
      const headroom = 1 - Math.min(0.998, depth[i] / cap);
      const r = headroom > 0 ? Math.pow(headroom, 0.65) : 0;
      room[i] = r;
      if (r <= 0) continue;
      // the easing only slows the rate; the room left is the hard limit
      const d = Math.min(cap - depth[i], grow * dt * (0.32 + noise[i] * 1.36) * r);
      if (d <= 0) continue;
      depth[i] += d;
      added += d;
    }
    return added;
  }

  /**
   * Snow cannot stand steeper than a talus angle: push the excess sideways.
   * `hold` (0..1 per column) is freshly dug snow that still has the strength
   * to keep its shape — the shovel's trench must not collapse the next frame.
   */
  function slump(depth, maxSlope = 1.2, passes = 3, hold = null) {
    const cols = depth.length;
    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < cols - 1; i++) {
        let slope = maxSlope;
        if (hold) {
          const h = Math.max(hold[i], hold[i + 1]);
          // 1 means "this snow can stand on its own": no slump at all
          if (h > 0) slope = maxSlope + 600 * h;
        }
        const diff = depth[i] - depth[i + 1];
        if (diff > slope) {
          const t = (diff - slope) * 0.5;
          depth[i] -= t;
          depth[i + 1] += t;
        } else if (diff < -slope) {
          const t = (-diff - slope) * 0.5;
          depth[i] += t;
          depth[i + 1] -= t;
        }
      }
    }
  }

  /** How much a single shovel pass can take out of one column. */
  function bite(falloff, vertical, speed, motion) {
    if (falloff <= 0 || vertical <= 0 || motion <= 0) return 0;
    return falloff * falloff * vertical * (22 + speed * 0.02) * motion;
  }

  /**
   * How hard a window top is being brushed: you have to be near the edge line,
   * within `reach` px on either side. No reach beyond that at all.
   */
  function aboveFactor(pointerY, surfaceY, reach) {
    if (!(reach > 0)) return pointerY >= surfaceY ? 1 : 0;
    return clamp(1 - Math.abs(pointerY - surfaceY) / reach, 0, 1);
  }

  /**
   * The drift along the bottom: anywhere inside the snow digs at full strength,
   * and above the surface the brush only reaches `reach` px — moving the pointer
   * away from the snow has to actually stop the shovelling.
   */
  function inSnowFactor(pointerY, surfaceY, reach) {
    if (pointerY >= surfaceY) return 1;
    const above = surfaceY - pointerY;
    return reach > 0 ? clamp(1 - above / reach, 0, 1) : 0;
  }

  /** 0 → 1 as idle time passes the grace period and approaches a full burial. */
  function idleRamp(idleSec, idleDelaySec, growSeconds, enabled) {
    if (!enabled) return 0;
    const away = Math.max(0, idleSec - idleDelaySec);
    return clamp(away / Math.max(30, growSeconds), 0, 1);
  }

  /** Adds a flake's worth of snow to one column, never above the screen. */
  function deposit(depth, col, amount, maxDepth) {
    const i = clamp(col | 0, 0, depth.length - 1);
    if (!(amount > 0)) return 0;
    const room = Math.max(0, maxDepth - depth[i]);
    const d = Math.min(room, amount);
    depth[i] += d;
    return d;
  }

  function meanDepth(depth) {
    if (!depth.length) return 0;
    let sum = 0;
    for (let i = 0; i < depth.length; i++) sum += depth[i];
    return sum / depth.length;
  }

  function maxSlopeOf(depth) {
    let worst = 0;
    for (let i = 0; i < depth.length - 1; i++) {
      const d = Math.abs(depth[i] - depth[i + 1]);
      if (d > worst) worst = d;
    }
    return worst;
  }

  return {
    clamp,
    smoothNoise,
    capFor,
    normalCapFor,
    growStep,
    slump,
    bite,
    aboveFactor,
    inSnowFactor,
    idleRamp,
    deposit,
    meanDepth,
    maxSlopeOf,
  };
});
