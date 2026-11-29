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
  const PARTICLE_STYLES = ['gentle', 'floaty', 'lively'];
  const MUSIC_STYLES = ['flowmusic', 'musicbox', 'both'];
  const WATERFALL_STYLES = ['aqua', 'warm', 'aurora'];
  const DEFAULT_WATERFALL_SHORTCUT = 'CommandOrControl+Alt+W';
  const ACCELERATOR_RE =
    /^((CommandOrControl|CmdOrCtrl|Command|Cmd|Control|Ctrl|Alt|Option|AltGr|Shift|Super|Meta)\+)*([A-Za-z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Tab|Backspace|Delete|Insert|Return|Enter|Up|Down|Left|Right|Home|End|PageUp|PageDown|Plus|Minus|,|\.)$/i;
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
    foregroundOnly: false, // only put snow on the frontmost window
    windowAmount: 100, // % (10 – 150) snow thickness on windows
    iconSnow: true, // snow settles lightly on desktop icons
    iconCoverage: 18, // % (0 – 100) of desktop icons that collect snow
    iconAmount: 40, // % (10 – 150) snow thickness on desktop icons
    driftAmount: 75, // % (10 – 150) bottom drift height multiplier
    atmosphereEnabled: true, // snowman, penguin, reindeer, snowplow
    atmosphereSpeed: 0.55, // 0.2 – 2.0 movement calmness multiplier
    plowAutoClear: true, // snowplow drives out to clear excess bottom snow
    plowThreshold: 65, // % (20 – 100) drift fullness that triggers the snowplow
    windowSnowmen: true, // gradually build snowmen on stationary windows
    idleSigns: true, // screen frost fade & stationary window freezing
    freezeIntensity: 70, // % (0 – 150) intensity of frost fade & window freezing
    particlesEnabled: true, // extra shovel mist, cannon snowballs, magic sparks & ice shards
    particlePhysics: 'floaty', // 'gentle' | 'floaty' | 'lively'
    soundEnabled: true, // sleigh bells, snow crunch & ice tinkle SFX
    sfxVolume: 55, // % (0 – 100) master SFX level
    bellsVolume: 75, // % (0 – 100) sleigh bells & snow cannon level
    iceVolume: 65, // % (0 – 100) ice shatter & crystal level
    flowVolume: 60, // % (0 – 100) shovel crunch & waterfall level
    musicEnabled: true, // gentle winter music & breeze
    musicVolume: 30, // % (0 – 100) music track / chimes level
    breezeVolume: 35, // % (0 – 100) winter wind ambience level
    musicStyle: 'flowmusic', // 'flowmusic' | 'musicbox' | 'both'
    waterfallMode: false, // turn mouse cursor into fast ice-melting waterfall
    waterfallWidth: 90, // px (35 – 220) width of waterfall stream
    waterfallPower: 2.5, // 1.0 – 5.0 melt speed multiplier
    waterfallStyle: 'aqua', // 'aqua' | 'warm' | 'aurora'
    waterfallShortcut: DEFAULT_WATERFALL_SHORTCUT, // global toggle shortcut
    idleDelaySec: 20, // grace period before "away" starts
    growSeconds: 210, // away time to reach a full snow day
    displayMode: 'all', // 'all' | 'selected'
    displayIds: [], // when 'selected'
    schedule: { enabled: false, until: null }, // until = epoch ms
  };

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  function isValidShortcut(value) {
    return typeof value === 'string' && value.length <= 64 && ACCELERATOR_RE.test(value.trim());
  }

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
    out.foregroundOnly = src.foregroundOnly === true;
    out.windowAmount = isNum(src.windowAmount)
      ? clamp(Math.round(src.windowAmount), 10, 150)
      : DEFAULTS.windowAmount;
    out.iconSnow = src.iconSnow !== false;
    out.iconCoverage = isNum(src.iconCoverage)
      ? clamp(Math.round(src.iconCoverage), 0, 100)
      : DEFAULTS.iconCoverage;
    out.iconAmount = isNum(src.iconAmount)
      ? clamp(Math.round(src.iconAmount), 10, 150)
      : DEFAULTS.iconAmount;
    out.driftAmount = isNum(src.driftAmount)
      ? clamp(Math.round(src.driftAmount), 10, 150)
      : DEFAULTS.driftAmount;
    out.atmosphereEnabled = src.atmosphereEnabled !== false;
    out.atmosphereSpeed = isNum(src.atmosphereSpeed)
      ? Math.round(clamp(src.atmosphereSpeed, 0.2, 2.0) * 20) / 20
      : DEFAULTS.atmosphereSpeed;
    out.plowAutoClear = src.plowAutoClear !== false;
    out.plowThreshold = isNum(src.plowThreshold)
      ? clamp(Math.round(src.plowThreshold), 20, 100)
      : DEFAULTS.plowThreshold;
    out.windowSnowmen = src.windowSnowmen !== false;
    out.idleSigns = src.idleSigns !== false;
    out.freezeIntensity = isNum(src.freezeIntensity)
      ? clamp(Math.round(src.freezeIntensity), 0, 150)
      : DEFAULTS.freezeIntensity;
    out.particlesEnabled = src.particlesEnabled !== false;
    out.particlePhysics = PARTICLE_STYLES.includes(src.particlePhysics)
      ? src.particlePhysics
      : DEFAULTS.particlePhysics;
    out.soundEnabled = src.soundEnabled !== false;
    out.sfxVolume = isNum(src.sfxVolume) ? clamp(Math.round(src.sfxVolume), 0, 100) : DEFAULTS.sfxVolume;
    out.bellsVolume = isNum(src.bellsVolume) ? clamp(Math.round(src.bellsVolume), 0, 100) : DEFAULTS.bellsVolume;
    out.iceVolume = isNum(src.iceVolume) ? clamp(Math.round(src.iceVolume), 0, 100) : DEFAULTS.iceVolume;
    out.flowVolume = isNum(src.flowVolume) ? clamp(Math.round(src.flowVolume), 0, 100) : DEFAULTS.flowVolume;
    out.musicEnabled = src.musicEnabled !== false;
    out.musicVolume = isNum(src.musicVolume) ? clamp(Math.round(src.musicVolume), 0, 100) : DEFAULTS.musicVolume;
    out.breezeVolume = isNum(src.breezeVolume) ? clamp(Math.round(src.breezeVolume), 0, 100) : DEFAULTS.breezeVolume;
    out.musicStyle = MUSIC_STYLES.includes(src.musicStyle) ? src.musicStyle : DEFAULTS.musicStyle;
    out.waterfallMode = src.waterfallMode === true;
    out.waterfallWidth = isNum(src.waterfallWidth)
      ? clamp(Math.round(src.waterfallWidth), 35, 220)
      : DEFAULTS.waterfallWidth;
    out.waterfallPower = isNum(src.waterfallPower)
      ? Math.round(clamp(src.waterfallPower, 1, 5) * 2) / 2
      : DEFAULTS.waterfallPower;
    out.waterfallStyle = WATERFALL_STYLES.includes(src.waterfallStyle)
      ? src.waterfallStyle
      : DEFAULTS.waterfallStyle;
    if (src.waterfallShortcut === '') {
      out.waterfallShortcut = '';
    } else if (isValidShortcut(src.waterfallShortcut)) {
      out.waterfallShortcut = src.waterfallShortcut.trim();
    } else {
      out.waterfallShortcut = DEFAULTS.waterfallShortcut;
    }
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
    PARTICLE_STYLES,
    MUSIC_STYLES,
    WATERFALL_STYLES,
    isValidShortcut,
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
