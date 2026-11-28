'use strict';

/* Settings window — a thin DOM layer over SettingsModel.
 * Every change saves immediately; the main process normalises and echoes the
 * settings back, so the UI always reflects what the app is really using. */

const M = window.SettingsModel;
const $ = (id) => document.getElementById(id);

let state = M.normalize({});
let displays = [];
let saving = false;

/* ------------------------------------------------------------------ helpers */

const pad = (n) => String(n).padStart(2, '0');

function toLocalInput(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

function fromLocalInput(value) {
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : null;
}

function setValue(el, value) {
  if (!el || document.activeElement === el) return;
  el.value = value;
}

/* ------------------------------------------------------------------ render */

function formatShortcut(acc) {
  if (!acc) return 'Off';
  const isMac = navigator.userAgent.includes('Mac');
  return acc
    .replace(/CommandOrControl|CmdOrCtrl/gi, isMac ? 'Cmd' : 'Ctrl')
    .replace(/Command/gi, 'Cmd')
    .replace(/Control/gi, 'Ctrl');
}

function keyEventToAccelerator(e) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('CommandOrControl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  let key = e.key;
  if (key === ' ') key = 'Space';
  else if (key === ',') key = ',';
  else if (key === '.') key = '.';
  else if (key === '+') key = 'Plus';
  else if (key === '-') key = 'Minus';
  else if (key.startsWith('Arrow')) key = key.slice(5);
  else if (key.length === 1) key = key.toUpperCase();

  const acc = [...parts, key].join('+');
  return M.isValidShortcut(acc) ? acc : null;
}

function renderSnow() {
  $('enabled').checked = state.enabled;
  $('waterfallMode').checked = state.waterfallMode;
  $('snowDay').checked = state.snowDay;
  $('thawOnReturn').checked = state.thawOnReturn;
  $('melt').checked = state.melt;
  $('windowSnow').checked = state.windowSnow;
  $('foregroundOnly').checked = state.foregroundOnly;
  $('iconSnow').checked = state.iconSnow;
  $('atmosphereEnabled').checked = state.atmosphereEnabled;
  $('plowAutoClear').checked = state.plowAutoClear;
  $('windowSnowmen').checked = state.windowSnowmen;
  $('idleSigns').checked = state.idleSigns;
  $('particlesEnabled').checked = state.particlesEnabled;
  $('soundEnabled').checked = state.soundEnabled;
  $('musicEnabled').checked = state.musicEnabled;

  for (const button of $('intensity').querySelectorAll('button')) {
    button.classList.toggle('active', button.dataset.value === state.intensity);
  }

  for (const button of $('particlePhysics').querySelectorAll('button')) {
    button.classList.toggle('active', button.dataset.value === state.particlePhysics);
    button.disabled = !state.particlesEnabled;
  }

  for (const button of $('musicStyle').querySelectorAll('button')) {
    button.classList.toggle('active', button.dataset.value === state.musicStyle);
    button.disabled = !state.musicEnabled;
  }

  for (const button of $('waterfallStyle').querySelectorAll('button')) {
    button.classList.toggle('active', button.dataset.value === state.waterfallStyle);
  }

  setValue($('fallSpeed'), state.fallSpeed);
  $('speedValue').textContent = `${state.fallSpeed.toFixed(1)}×`;

  setValue($('driftAmount'), state.driftAmount);
  $('driftAmountValue').textContent = `${state.driftAmount}%`;

  setValue($('windowAmount'), state.windowAmount);
  $('windowAmountValue').textContent = `${state.windowAmount}%`;

  setValue($('iconCoverage'), state.iconCoverage);
  $('iconCoverageValue').textContent = `${state.iconCoverage}%`;

  setValue($('iconAmount'), state.iconAmount);
  $('iconAmountValue').textContent = `${state.iconAmount}%`;

  setValue($('atmosphereSpeed'), state.atmosphereSpeed);
  $('atmosphereSpeedValue').textContent = `${state.atmosphereSpeed.toFixed(2)}×`;

  setValue($('plowThreshold'), state.plowThreshold);
  $('plowThresholdValue').textContent = `${state.plowThreshold}%`;

  setValue($('freezeIntensity'), state.freezeIntensity);
  $('freezeIntensityValue').textContent = `${state.freezeIntensity}%`;

  setValue($('sfxVolume'), state.sfxVolume);
  $('sfxVolumeValue').textContent = `${state.sfxVolume}%`;

  setValue($('musicVolume'), state.musicVolume);
  $('musicVolumeValue').textContent = `${state.musicVolume}%`;

  setValue($('waterfallWidth'), state.waterfallWidth);
  $('waterfallWidthValue').textContent = `${state.waterfallWidth} px`;

  setValue($('waterfallPower'), state.waterfallPower);
  $('waterfallPowerValue').textContent = `${state.waterfallPower.toFixed(1)}×`;

  $('waterfallShortcutDisplay').textContent = formatShortcut(state.waterfallShortcut);
  setValue($('waterfallShortcutInput'), state.waterfallShortcut);
  $('waterfallShortcutInput').classList.remove('invalid');

  const growMinutes = state.growSeconds / 60;
  setValue($('grow'), growMinutes);
  $('growValue').textContent = `${Number.isInteger(growMinutes) ? growMinutes : growMinutes.toFixed(1)} min`;

  // Disable dependent controls when parent feature is off
  $('grow').disabled = !state.snowDay;
  $('growValue').style.opacity = state.snowDay ? '1' : '0.45';
  $('foregroundOnly').disabled = !state.windowSnow;
  $('windowAmount').disabled = !state.windowSnow;
  $('iconCoverage').disabled = !state.iconSnow;
  $('iconAmount').disabled = !state.iconSnow;
  $('atmosphereSpeed').disabled = !state.atmosphereEnabled;
  $('plowAutoClear').disabled = !state.atmosphereEnabled;
  $('plowThreshold').disabled = !state.atmosphereEnabled || !state.plowAutoClear;
  $('freezeIntensity').disabled = !state.idleSigns;
  $('sfxVolume').disabled = !state.soundEnabled;
  $('musicVolume').disabled = !state.musicEnabled;
}

function renderDisplays() {
  const container = $('displays');
  container.textContent = '';

  if (!displays.length) {
    const empty = document.createElement('div');
    empty.className = 'dim';
    empty.textContent = 'No displays found';
    container.append(empty);
    return;
  }

  const active = new Set(M.activeDisplayIds(state, displays));

  for (const display of displays) {
    const row = document.createElement('label');
    row.className = 'display' + (active.has(display.id) ? ' on' : '');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = active.has(display.id);
    checkbox.addEventListener('change', () => {
      state = M.setDisplay(state, display.id, checkbox.checked, displays);
      save();
    });

    const meta = document.createElement('div');
    meta.className = 'meta';

    const name = document.createElement('div');
    name.className = 'name';
    name.append(
      document.createTextNode(
        display.label || (display.internal ? 'Built-in display' : 'Display')
      )
    );
    if (display.primary) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = 'Main';
      name.append(tag);
    }

    const dim = document.createElement('div');
    dim.className = 'dim';
    dim.textContent = `${display.width} × ${display.height}${
      display.scaleFactor && display.scaleFactor !== 1 ? ` @2x` : ''
    }`;

    meta.append(name, dim);
    row.append(checkbox, meta);
    container.append(row);
  }
}

function renderSchedule() {
  const schedule = state.schedule;
  $('scheduleEnabled').checked = schedule.enabled;
  $('until').disabled = !schedule.enabled;
  setValue($('until'), schedule.until ? toLocalInput(schedule.until) : '');
  renderStatus();
}

function renderStatus() {
  const el = $('scheduleStatus');
  const now = Date.now();
  el.textContent = M.describeSchedule(state, now);
  el.classList.toggle('expired', M.isScheduleExpired(state, now));
}

function render() {
  renderSnow();
  renderDisplays();
  renderSchedule();
}

/* -------------------------------------------------------------------- save */

async function save() {
  if (saving) return;
  saving = true;
  try {
    state = M.normalize(await window.snowscreen.saveSettings(JSON.parse(JSON.stringify(state))));
    render();
  } finally {
    saving = false;
  }
}

/* ------------------------------------------------------------------- wiring */

$('enabled').addEventListener('change', (e) => {
  state.enabled = e.target.checked;
  save();
});

$('intensity').addEventListener('click', (e) => {
  const button = e.target.closest('button[data-value]');
  if (!button) return;
  state.intensity = button.dataset.value;
  save();
});

$('particlePhysics').addEventListener('click', (e) => {
  const button = e.target.closest('button[data-value]');
  if (!button) return;
  state.particlePhysics = button.dataset.value;
  save();
});

$('musicStyle').addEventListener('click', (e) => {
  const button = e.target.closest('button[data-value]');
  if (!button) return;
  state.musicStyle = button.dataset.value;
  save();
});

$('waterfallStyle').addEventListener('click', (e) => {
  const button = e.target.closest('button[data-value]');
  if (!button) return;
  state.waterfallStyle = button.dataset.value;
  save();
});

$('fallSpeed').addEventListener('input', (e) => {
  state.fallSpeed = Number(e.target.value);
  $('speedValue').textContent = `${state.fallSpeed.toFixed(1)}×`;
});

$('fallSpeed').addEventListener('change', () => save());

$('grow').addEventListener('input', (e) => {
  state.growSeconds = Number(e.target.value) * 60;
  $('growValue').textContent = `${Number(e.target.value)} min`;
});

$('grow').addEventListener('change', () => save());

for (const id of [
  'snowDay',
  'thawOnReturn',
  'melt',
  'windowSnow',
  'foregroundOnly',
  'iconSnow',
  'atmosphereEnabled',
  'plowAutoClear',
  'windowSnowmen',
  'idleSigns',
  'particlesEnabled',
  'soundEnabled',
  'musicEnabled',
  'waterfallMode',
]) {
  $(id).addEventListener('change', (e) => {
    state[id] = e.target.checked;
    save();
  });
}

function wireRange(id, labelId, fmt) {
  const el = $(id);
  el.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    state[id] = val;
    $(labelId).textContent = fmt(val);
  });
  el.addEventListener('change', () => save());
}

wireRange('driftAmount', 'driftAmountValue', (v) => `${v}%`);
wireRange('windowAmount', 'windowAmountValue', (v) => `${v}%`);
wireRange('iconCoverage', 'iconCoverageValue', (v) => `${v}%`);
wireRange('iconAmount', 'iconAmountValue', (v) => `${v}%`);
wireRange('atmosphereSpeed', 'atmosphereSpeedValue', (v) => `${v.toFixed(2)}×`);
wireRange('plowThreshold', 'plowThresholdValue', (v) => `${v}%`);
wireRange('freezeIntensity', 'freezeIntensityValue', (v) => `${v}%`);
wireRange('sfxVolume', 'sfxVolumeValue', (v) => `${v}%`);
wireRange('musicVolume', 'musicVolumeValue', (v) => `${v}%`);
wireRange('waterfallWidth', 'waterfallWidthValue', (v) => `${v} px`);
wireRange('waterfallPower', 'waterfallPowerValue', (v) => `${v.toFixed(1)}×`);

let recordingShortcut = false;
const recordBtn = $('recordWaterfallShortcut');
const shortcutInput = $('waterfallShortcutInput');

function stopRecording() {
  recordingShortcut = false;
  recordBtn.classList.remove('recording');
  recordBtn.textContent = 'Press keys to record…';
}

recordBtn.addEventListener('click', () => {
  recordingShortcut = !recordingShortcut;
  recordBtn.classList.toggle('recording', recordingShortcut);
  recordBtn.textContent = recordingShortcut ? 'Press shortcut combo (Esc cancels)…' : 'Press keys to record…';
});

window.addEventListener('keydown', (e) => {
  if (!recordingShortcut) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Escape') {
    stopRecording();
    return;
  }
  const acc = keyEventToAccelerator(e);
  if (!acc) return;
  stopRecording();
  state.waterfallShortcut = acc;
  save();
});

shortcutInput.addEventListener('input', (e) => {
  const raw = e.target.value.trim();
  const valid = raw === '' || M.isValidShortcut(raw);
  shortcutInput.classList.toggle('invalid', !valid);
});

shortcutInput.addEventListener('change', (e) => {
  const raw = e.target.value.trim();
  if (raw === '' || M.isValidShortcut(raw)) {
    state.waterfallShortcut = raw;
    shortcutInput.classList.remove('invalid');
    save();
  } else {
    shortcutInput.classList.add('invalid');
  }
});

$('waterfallPresets').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-shortcut]');
  if (!btn) return;
  stopRecording();
  state.waterfallShortcut = btn.dataset.shortcut;
  save();
});

$('allScreens').addEventListener('click', () => {
  state = M.selectAllDisplays(state);
  save();
});

$('mainScreen').addEventListener('click', () => {
  state = M.selectPrimaryDisplay(state, displays);
  save();
});

$('scheduleEnabled').addEventListener('change', (e) => {
  const enabled = e.target.checked;
  let until = state.schedule.until;
  if (enabled && !until) until = Date.now() + 2 * 60 * 60 * 1000;
  state.schedule = { enabled, until };
  save();
});

$('until').addEventListener('change', (e) => {
  const until = fromLocalInput(e.target.value);
  state.schedule = { enabled: until !== null, until };
  save();
});

$('presets').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;

  const now = Date.now();
  let until = null;

  if (button.dataset.min) {
    until = now + Number(button.dataset.min) * 60 * 1000;
  } else if (button.dataset.tonight) {
    const d = new Date();
    d.setHours(23, 0, 0, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    until = d.getTime();
  } else if (button.dataset.tomorrow) {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    until = d.getTime();
  }

  if (until === null) return;
  state.schedule = { enabled: true, until };
  save();
});

$('reset').addEventListener('click', () => {
  state = M.normalize({});
  save();
});

$('quit').addEventListener('click', () => window.snowscreen.quit());

window.snowscreen.onSettingsChanged((next) => {
  state = M.normalize(next);
  render();
});

window.snowscreen.onDisplaysChanged((next) => {
  displays = Array.isArray(next) ? next : [];
  renderDisplays();
});

/* --------------------------------------------------------------------- init */

if (navigator.userAgent.includes('Mac')) document.body.classList.add('mac');
setInterval(renderStatus, 1000);

(async () => {
  const [loaded, screens] = await Promise.all([
    window.snowscreen.getSettings(),
    window.snowscreen.getDisplays(),
  ]);
  state = M.normalize(loaded);
  displays = Array.isArray(screens) ? screens : [];
  render();
})();
