'use strict';

/* Settings model: defaults, validation, display selection and the "stop at"
 * schedule. No DOM and no Electron, so both the main process and the settings
 * window load the same file and the tests can hammer it. */

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SettingsModel = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const INTENSITIES = ['light', 'medium', 'blizzard'];
  const SPEED_MIN = 0.3;
  const SPEED_MAX = 3;
  const GROW_MIN_SEC = 60;
  const GROW_MAX_SEC = 1800;

  const DEFAULTS = {
    enabled: true,
    intensity: 'medium', // light | medium | blizzard
    fallSpeed: 1, // 0.3 – 3, flake fall speed multiplier
    snowDay: true, // bury the screen while idle
    thawOnReturn: true, // melt the deep drift back down when you come back
    melt: false, // always melt slowly
    windowSnow: true, // snow settles on top of other apps' windows
    idleDelaySec: 20, // grace period before "away" starts
    growSeconds: 210, // away time to reach a full snow day
    displayMode: 'all', // 'all' | 'selected'
    displayIds: [], // when 'selected'
    schedule: { enabled: false, until: null }, // until = epoch ms
  };

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  function normalize(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = { ...DEFAULTS };

    out.enabled = src.enabled !== false;
    out.intensity = INTENSITIES.includes(src.intensity) ? src.intensity : DEFAULTS.intensity;
    out.fallSpeed = isNum(src.fallSpeed)
      ? Math.round(clamp(src.fallSpeed, SPEED_MIN, SPEED_MAX) * 10) / 10
      : DEFAULTS.fallSpeed;
    out.snowDay = src.snowDay !== false;
    out.thawOnReturn = src.thawOnReturn !== false;
    out.melt = src.melt === true;
    out.windowSnow = src.windowSnow !== false;
    out.idleDelaySec = isNum(src.idleDelaySec)
      ? clamp(Math.round(src.idleDelaySec), 5, 600)
      : DEFAULTS.idleDelaySec;
    out.growSeconds = isNum(src.growSeconds)
      ? clamp(Math.round(src.growSeconds), GROW_MIN_SEC, GROW_MAX_SEC)
      : DEFAULTS.growSeconds;

    out.displayMode = src.displayMode === 'selected' ? 'selected' : 'all';
    const ids = Array.isArray(src.displayIds) ? src.displayIds : [];
    out.displayIds = [...new Set(ids.filter(isNum))];

    const schedule = src.schedule && typeof src.schedule === 'object' ? src.schedule : {};
    out.schedule = {
      enabled: schedule.enabled === true,
      until: isNum(schedule.until) ? Math.round(schedule.until) : null,
    };
    if (!out.schedule.until) out.schedule.enabled = false;

    return out;
  }

  function speedMultiplier(settings) {
    return clamp(isNum(settings && settings.fallSpeed) ? settings.fallSpeed : 1, SPEED_MIN, SPEED_MAX);
  }

  /* ------------------------------------------------------------- displays */

  /** Which display ids should carry snow right now. */
  function activeDisplayIds(settings, displays) {
    const list = Array.isArray(displays) ? displays : [];
    if (!list.length) return [];
    if (!settings || settings.displayMode !== 'selected') return list.map((d) => d.id);

    const available = new Set(list.map((d) => d.id));
    const chosen = (settings.displayIds || []).filter((id) => available.has(id));
    if (chosen.length) return chosen;

    // Nothing selected: fall back to the main screen rather than to nothing,
    // so the app is never silently invisible.
    const primary = list.find((d) => d.primary) || list[0];
    return primary ? [primary.id] : [];
  }

  function isDisplayEnabled(settings, displayId, displays) {
    return activeDisplayIds(settings, displays).includes(displayId);
  }

  /** Turn one display on/off, switching to 'selected' mode when needed. */
  function setDisplay(settings, displayId, enabled, displays) {
    const next = { ...settings };
    const current = new Set(activeDisplayIds(settings, displays));
    if (enabled) current.add(displayId);
    else current.delete(displayId);

    const available = (Array.isArray(displays) ? displays : []).map((d) => d.id);
    next.displayMode = 'selected';
    next.displayIds = [...current].filter((id) => available.includes(id));
    return next;
  }

  function selectAllDisplays(settings) {
    return { ...settings, displayMode: 'all', displayIds: [] };
  }

  function selectPrimaryDisplay(settings, displays) {
    const primary = (Array.isArray(displays) ? displays : []).find((d) => d.primary);
    const id = primary ? primary.id : displays && displays[0] ? displays[0].id : null;
    return {
      ...settings,
      displayMode: 'selected',
      displayIds: id == null ? [] : [id],
    };
  }

  /* ------------------------------------------------------------- schedule */

  function scheduleRemainingMs(settings, now) {
    const schedule = settings && settings.schedule;
    if (!schedule || !schedule.enabled || !isNum(schedule.until)) return null;
    return schedule.until - now;
  }

  function isScheduleExpired(settings, now) {
    const remaining = scheduleRemainingMs(settings, now);
    return remaining !== null && remaining <= 0;
  }

  /** The schedule is one-shot: when it fires, snow goes off and stays off. */
  function applyExpiry(settings) {
    return { ...settings, enabled: false, schedule: { enabled: false, until: null } };
  }

  function formatDuration(ms) {
    const total = Math.max(0, Math.round(ms / 1000));
    if (total < 60) return `${total}s`;
    const minutes = Math.round(total / 60);
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours}h ${rest}m` : `${hours}h`;
  }

  function formatClock(ts) {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function describeSchedule(settings, now) {
    const remaining = scheduleRemainingMs(settings, now);
    if (remaining === null) return 'Snow runs until you turn it off';
    if (remaining <= 0) return 'Schedule ended';
    return `Snow stops at ${formatClock(settings.schedule.until)} · ${formatDuration(remaining)} left`;
  }

  return {
    DEFAULTS,
    INTENSITIES,
    SPEED_MIN,
    SPEED_MAX,
    GROW_MIN_SEC,
    GROW_MAX_SEC,
    normalize,
    speedMultiplier,
    activeDisplayIds,
    isDisplayEnabled,
    setDisplay,
    selectAllDisplays,
    selectPrimaryDisplay,
    scheduleRemainingMs,
    isScheduleExpired,
    applyExpiry,
    formatDuration,
    formatClock,
    describeSchedule,
  };
});
