'use strict';

/**
 * SnowScreen — main process.
 *
 * One frameless, transparent, click-through, always-on-top window per display.
 * The windows never take focus and never see a click: they only draw.
 * Cursor position + system idle time are polled here and pushed to the
 * renderer, which owns the whole simulation.
 */

const path = require('path');
const fs = require('fs');
const { spawn, execFileSync } = require('child_process');
const {
  app,
  BrowserWindow,
  screen,
  powerMonitor,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  ipcMain,
} = require('electron');
const Settings = require('../renderer/settings-model.js');
const { filterWindows } = require('../renderer/window-filter.js');

const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const DEMO = process.env.SNOWSCREEN_DEMO === '1' || process.argv.includes('--demo');

// Main-process logging: stdout when launched from a terminal, plus a file so a
// packaged build can still be diagnosed (SNOWSCREEN_LOG=/tmp/snowscreen.log).
const LOG_FILE = process.env.SNOWSCREEN_LOG || null;
function log(...args) {
  const line = args
    .map((a) => (typeof a === 'string' ? a : a && a.stack ? a.stack : JSON.stringify(a)))
    .join(' ');
  if (LOG_FILE) {
    try {
      fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`);
    } catch (_) {
      /* logging must never throw */
    }
  }
  process.stdout.write(`[snowscreen] ${line}\n`);
}

process.on('uncaughtException', (err) => log('fatal:', err));
process.on('unhandledRejection', (err) => log('unhandled rejection:', err));

let settings = Settings.normalize({});
/** @type {Map<number, {win: BrowserWindow, bounds: Electron.Rectangle}>} */
const overlays = new Map();
let tray = null;
let tickTimer = null;
let settingsWin = null;
let shuttingDown = false;
let lastTrayMinute = -1;
let windowInfo = null;
let lastWindows = [];
let windowInfoFailures = 0;

/* ------------------------------------------------------------------ config */

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8');
    settings = Settings.normalize(JSON.parse(raw));
  } catch (_) {
    settings = Settings.normalize({});
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
  } catch (err) {
    log('could not save settings', err);
  }
}

/* ----------------------------------------------------------------- overlay */

function createOverlay(display) {
  const { x, y, width, height } = display.bounds;

  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    acceptFirstMouse: false,
    roundedCorners: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  // Everything above normal windows, above full-screen apps, on every Space.
  win.setAlwaysOnTop(true, 'screen-saver');
  if (IS_MAC) {
    win.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
  }
  win.setMenuBarVisibility(false);
  if (IS_WIN) win.setSkipTaskbar(true);

  // Draw only: every click, drag and scroll goes to whatever is underneath.
  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => log('overlay loaded', display.id));
  win.webContents.on('did-fail-load', (_e, code, desc) =>
    log('overlay failed to load', code, desc)
  );
  win.once('ready-to-show', () => {
    log('ready-to-show', display.id, 'primary=', primaryId());
    if (settings.enabled) win.showInactive();
    send(win, 'settings', { ...settings });
    send(win, 'windows', windowsFor({ x, y, width, height }));
    send(win, 'display', { topInset: topInsetFor(display), primary: display.id === primaryId() });
    if (DEMO) send(win, 'command', 'demo');
    if (process.env.SNOWSCREEN_SHOT && display.id === primaryId()) maybeCapture(win);
  });
  if (DEMO) {
    win.webContents.on('console-message', (...args) => {
      const msg = args
        .map((a) => (a && typeof a === 'object' && 'message' in a ? a.message : a))
        .filter((a) => typeof a === 'string')
        .join(' ');
      if (msg) log('renderer:', msg);
    });
    win.webContents.on('preload-error', (_e, p, err) => log('preload error:', p, err));
  }
  win.webContents.on('render-process-gone', () => {
    setTimeout(() => rebuildWindows(), 800);
  });

  overlays.set(display.id, { win, bounds: { x, y, width, height } });
  return win;
}

function primaryId() {
  try {
    return screen.getPrimaryDisplay().id;
  } catch (_) {
    return -1;
  }
}

/** Plain description of the displays, for the settings window and the tray. */
function displayInfo() {
  const primary = primaryId();
  return screen.getAllDisplays().map((d) => ({
    id: d.id,
    label: d.label || '',
    internal: !!d.internal,
    primary: d.id === primary,
    width: d.bounds.width,
    height: d.bounds.height,
    scaleFactor: d.scaleFactor,
  }));
}

/**
 * Height of the strip at the top of this display that belongs to the system:
 * the menu bar with the clock, Wi-Fi and battery on macOS, nothing on Windows.
 * Snow is never drawn into it.
 */
function topInsetFor(display) {
  try {
    const inset = display.workArea.y - display.bounds.y;
    return inset > 0 ? inset : 0;
  } catch (_) {
    return 0;
  }
}

// Dev helper: dumps a window's own pixels to a PNG, for checking the render
// without a screen recorder.
function captureWindow(win, out, delay) {
  setTimeout(async () => {
    try {
      if (process.env.SNOWSCREEN_SHOT_SCROLL === '1') {
        await win.webContents.executeJavaScript(
          'const m = document.querySelector("main"); if (m) m.scrollTop = m.scrollHeight;'
        );
        await new Promise((r) => setTimeout(r, 250));
      }
      const image = await win.webContents.capturePage();
      fs.writeFileSync(out, image.toPNG());
      const size = image.getSize();
      log(`captured ${size.width}x${size.height} -> ${out}`);
    } catch (err) {
      log('capture failed', err);
    }
  }, delay);
}

function maybeCapture(win) {
  const out = process.env.SNOWSCREEN_SHOT;
  if (!out) return;
  captureWindow(win, out, Number(process.env.SNOWSCREEN_SHOT_DELAY || 3500));
}

function send(win, channel, payload) {
  if (!win || win.isDestroyed() || !win.webContents || win.webContents.isDestroyed()) return;
  win.webContents.send(channel, payload);
}

function broadcast(channel, payload) {
  for (const { win } of overlays.values()) send(win, channel, payload);
}

function pushSettings() {
  broadcast('settings', { ...settings });
  send(settingsWin, 'settings:update', { ...settings });
}

function destroyOverlays() {
  for (const { win } of overlays.values()) {
    if (!win.isDestroyed()) win.destroy();
  }
  overlays.clear();
}

function rebuildWindows() {
  if (shuttingDown) return;
  const displays = displayInfo();
  const wanted = new Set(Settings.activeDisplayIds(settings, displays));

  for (const [id, { win }] of overlays) {
    if (!wanted.has(id)) {
      if (!win.isDestroyed()) win.destroy();
      overlays.delete(id);
    }
  }
  for (const display of screen.getAllDisplays()) {
    if (wanted.has(display.id) && !overlays.has(display.id)) createOverlay(display);
  }
  startTick();
}

function setVisible(visible) {
  for (const { win } of overlays.values()) {
    if (win.isDestroyed()) continue;
    if (visible) {
      win.setAlwaysOnTop(true, 'screen-saver');
      if (IS_MAC) {
        win.setVisibleOnAllWorkspaces(true, {
          visibleOnFullScreen: true,
          skipTransformProcessType: true,
        });
      }
      win.showInactive();
    } else {
      win.hide();
    }
  }
}

/* ----------------------------------------------------------------- mutate */

function applySettings(next) {
  const before = JSON.stringify([settings.displayMode, settings.displayIds]);
  const prevShortcut = settings.waterfallShortcut;
  settings = Settings.normalize(next);
  saveSettings();
  syncWindowInfo();

  if (JSON.stringify([settings.displayMode, settings.displayIds]) !== before) {
    rebuildWindows();
  }
  if (settings.waterfallShortcut !== prevShortcut) {
    registerShortcuts();
  }
  setVisible(settings.enabled);
  pushSettings();
  rebuildTray();
}

function toggleEnabled() {
  applySettings({ ...settings, enabled: !settings.enabled });
}

function toggleWaterfall() {
  applySettings({ ...settings, waterfallMode: !settings.waterfallMode });
}

function registerShortcuts() {
  if (!app.isReady()) return;
  globalShortcut.unregisterAll();
  globalShortcut.register('CommandOrControl+Alt+S', toggleEnabled);
  globalShortcut.register('CommandOrControl+Alt+C', clearSnow);
  globalShortcut.register('CommandOrControl+Alt+,', () => openSettings());
  if (settings.waterfallShortcut) {
    try {
      const ok = globalShortcut.register(settings.waterfallShortcut, toggleWaterfall);
      if (!ok) log('could not register waterfall shortcut:', settings.waterfallShortcut);
    } catch (err) {
      log('invalid waterfall shortcut:', settings.waterfallShortcut, err.message);
    }
  }
}

function clearSnow() {
  broadcast('command', 'clear');
}

function setIntensity(value) {
  if (!Settings.INTENSITIES.includes(value)) return;
  applySettings({ ...settings, intensity: value });
}

function setDisplayEnabled(displayId, enabled) {
  applySettings(Settings.setDisplay(settings, displayId, enabled, displayInfo()));
}

/* -------------------------------------------------------------- simulation */

/* ------------------------------------------------------- window enumeration */
// Snow settles on the top edge of other apps' windows. A tiny native helper
// prints their rectangles as JSON lines — nothing else about them is read.

let macTriedCompile = false;
let macUseJxaFallback = false;

const MAC_JXA_WINDOWINFO = `
ObjC.import('CoreGraphics');
ObjC.import('Foundation');
const skip = new Set(['Window Server', 'Dock', 'SnowScreen', 'Control Center', 'Notification Center', 'SystemUIServer', 'Spotlight', 'Screenshot', 'screencaptureui', 'WindowManager', 'loginwindow']);
const num = (v) => (v ? ObjC.unwrap(v) : 0);
while (true) {
  const arr = [];
  const raw = $.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, 0);
  const count = raw ? $.CFArrayGetCount(raw) : 0;
  let z = 0;
  for (let i = 0; i < count; i++) {
    const d = ObjC.castRefToObject($.CFArrayGetValueAtIndex(raw, i));
    const layer = num(d.objectForKey('kCGWindowLayer'));
    if (layer !== 0) continue;
    const owner = String(num(d.objectForKey('kCGWindowOwnerName')) || '');
    if (!owner || skip.has(owner)) continue;
    const alpha = num(d.objectForKey('kCGWindowAlpha'));
    if (alpha < 0.05) continue;
    const b = d.objectForKey('kCGWindowBounds');
    if (!b) continue;
    const x = num(b.objectForKey('X'));
    const y = num(b.objectForKey('Y'));
    const w = num(b.objectForKey('Width'));
    const h = num(b.objectForKey('Height'));
    if (w < 120 || h < 60) continue;
    arr.push({ id: num(d.objectForKey('kCGWindowNumber')), pid: num(d.objectForKey('kCGWindowOwnerPID')), z: z++, owner, x, y, w, h });
  }
  $.printf('%s\\n', JSON.stringify(arr));
  $.NSThread.sleepForTimeInterval(0.2);
}
`;

function macBinaryCompatible(binPath) {
  try {
    const fd = fs.openSync(binPath, 'r');
    const hdr = Buffer.alloc(8);
    const n = fs.readSync(fd, hdr, 0, 8, 0);
    fs.closeSync(fd);
    if (n < 8) return false;
    const magic = hdr.readUInt32BE(0);
    // Universal fat Mach-O (0xcafebabe or 0xbebafeca)
    if (magic === 0xcafebabe || magic === 0xbebafeca) return true;
    // Little-endian 64-bit Mach-O magic (cffaedfe BE == feedfacf LE)
    if (hdr.readUInt32LE(0) === 0xfeedfacf) {
      const cputype = hdr.readUInt32LE(4);
      if (process.arch === 'arm64') return cputype === 0x0100000c;
      if (process.arch === 'x64') return cputype === 0x01000007;
    }
    return true;
  } catch (_) {
    return false;
  }
}

function tryCompileMacHelper() {
  if (macTriedCompile) return null;
  macTriedCompile = true;
  const swiftSrc = path.join(__dirname, '..', 'native', 'windowinfo.swift');
  if (!fs.existsSync(swiftSrc)) return null;

  const devTarget = path.join(__dirname, '..', 'build', 'windowinfo');
  const cacheTarget = path.join(app.getPath('userData'), 'windowinfo');
  const target = !app.isPackaged ? devTarget : cacheTarget;
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    execFileSync('swiftc', ['-O', '-o', target, swiftSrc], { stdio: 'ignore', timeout: 30000 });
    fs.chmodSync(target, 0o755);
    log('compiled macOS window enumerator for', process.arch, '->', target);
    return target;
  } catch (err) {
    log('swiftc unavailable or failed:', err.message);
    return null;
  }
}

function windowInfoPath() {
  const name = IS_WIN ? 'windowinfo.ps1' : 'windowinfo';
  if (app.isPackaged) {
    const cached = path.join(app.getPath('userData'), name);
    if (IS_MAC && fs.existsSync(cached) && macBinaryCompatible(cached)) return cached;
    return path.join(process.resourcesPath, 'native', name);
  }
  const inBuild = path.join(__dirname, '..', 'build', name);
  if (fs.existsSync(inBuild)) return inBuild;
  return path.join(__dirname, '..', 'native', name);
}

/** Windows that touch this overlay, in overlay-local coordinates. */
function windowsFor(bounds) {
  return filterWindows(lastWindows, bounds, {
    isMac: IS_MAC,
    selfPid: process.pid,
    enabled: settings.windowSnow || settings.iconSnow,
  });
}

function pushWindows() {
  for (const { win, bounds } of overlays.values()) {
    send(win, 'windows', windowsFor(bounds));
  }
}

function startWindowInfo() {
  if (windowInfo || shuttingDown || (!settings.windowSnow && !settings.iconSnow)) return;

  let bin = windowInfoPath();
  if (IS_MAC && !macUseJxaFallback) {
    const swiftSrc = path.join(__dirname, '..', 'native', 'windowinfo.swift');
    const missingOrBad = !fs.existsSync(bin) || !macBinaryCompatible(bin);
    const devStale =
      !app.isPackaged &&
      fs.existsSync(swiftSrc) &&
      fs.existsSync(bin) &&
      fs.statSync(swiftSrc).mtimeMs > fs.statSync(bin).mtimeMs + 1000;
    if (missingOrBad || devStale) {
      const compiled = tryCompileMacHelper();
      if (compiled) bin = compiled;
      else if (missingOrBad) macUseJxaFallback = true;
    }
  }

  if (!macUseJxaFallback && !fs.existsSync(bin)) {
    log('window enumerator missing at', bin, '- window-top snow is off');
    return;
  }

  if (IS_MAC && !macUseJxaFallback && !app.isPackaged) {
    try {
      fs.chmodSync(bin, 0o755);
    } catch (_) {
      /* ignore if read-only */
    }
  }

  let receivedOutput = false;
  try {
    if (IS_WIN) {
      windowInfo = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', bin],
        { windowsHide: true }
      );
    } else if (IS_MAC && macUseJxaFallback) {
      windowInfo = spawn('osascript', ['-l', 'JavaScript', '-e', MAC_JXA_WINDOWINFO], {
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } else {
      windowInfo = spawn(bin, [], { stdio: ['ignore', 'pipe', 'ignore'] });
    }
  } catch (err) {
    log('window enumerator failed to start:', err.message);
    windowInfo = null;
    if (IS_MAC && !macUseJxaFallback) {
      macUseJxaFallback = true;
      setTimeout(startWindowInfo, 250);
    }
    return;
  }

  let buffer = '';
  windowInfo.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      try {
        const list = JSON.parse(line);
        if (Array.isArray(list)) {
          receivedOutput = true;
          windowInfoFailures = 0;
          lastWindows = list;
          pushWindows();
        }
      } catch (_) {
        /* partial or malformed line — the next one will be fine */
      }
    }
  });

  windowInfo.on('error', (err) => {
    log('window enumerator error:', err.message);
    if (IS_MAC && !macUseJxaFallback) {
      macUseJxaFallback = true;
    }
  });
  windowInfo.on('exit', () => {
    windowInfo = null;
    if (shuttingDown || (!settings.windowSnow && !settings.iconSnow)) return;
    if (IS_MAC && !receivedOutput && !macUseJxaFallback) {
      const compiled = tryCompileMacHelper();
      if (!compiled) macUseJxaFallback = true;
      setTimeout(startWindowInfo, 300);
      return;
    }
    windowInfoFailures += 1;
    if (windowInfoFailures > 3) {
      log('window enumerator keeps exiting — snow on window tops is off until restart');
      return;
    }
    setTimeout(startWindowInfo, 5000);
  });
  log('window enumerator started', macUseJxaFallback ? 'osascript(JXA)' : bin);
}

function stopWindowInfo() {
  lastWindows = [];
  broadcast('windows', []);
  if (windowInfo) {
    const child = windowInfo;
    windowInfo = null;
    try {
      child.kill();
    } catch (_) {
      /* already gone */
    }
  }
}

function syncWindowInfo() {
  if (settings.windowSnow || settings.iconSnow) startWindowInfo();
  else stopWindowInfo();
}

function startTick() {
  if (tickTimer) clearInterval(tickTimer);
  const started = Date.now();
  let seconds = 0;

  tickTimer = setInterval(() => {
    let idleSec;
    try {
      idleSec = DEMO ? 260 : powerMonitor.getSystemIdleTime();
    } catch (_) {
      idleSec = 0;
    }

    let point = { x: -10000, y: -10000 };
    try {
      point = screen.getCursorScreenPoint();
    } catch (_) {
      /* ignore */
    }

    for (const { win, bounds } of overlays.values()) {
      if (win.isDestroyed()) continue;
      const inside =
        point.x >= bounds.x &&
        point.x < bounds.x + bounds.width &&
        point.y >= bounds.y &&
        point.y < bounds.y + bounds.height;
      send(win, 'tick', {
        t: Date.now(),
        x: point.x - bounds.x,
        y: point.y - bounds.y,
        inside,
        idleSec,
        demo: DEMO,
        drift: Date.now() - started,
      });
    }

    // once a second: fire the schedule, and keep the countdown in the tray true
    if (++seconds % 30 === 0) {
      const now = Date.now();
      if (Settings.isScheduleExpired(settings, now)) {
        log('schedule ended — turning the snow off');
        applySettings(Settings.applyExpiry(settings));
        return;
      }
      if (settings.schedule.enabled) {
        const minute = Math.floor(now / 60000);
        if (minute !== lastTrayMinute) {
          lastTrayMinute = minute;
          rebuildTray();
        }
      }
    }
  }, 33);
}

/* -------------------------------------------------------------------- tray */

function rebuildTray() {
  if (!tray) return;
  const displays = displayInfo();
  const active = new Set(Settings.activeDisplayIds(settings, displays));

  const screenItems = [
    {
      label: 'All screens',
      type: 'radio',
      checked: settings.displayMode === 'all',
      click: () => applySettings(Settings.selectAllDisplays(settings)),
    },
    {
      label: 'Main screen only',
      type: 'radio',
      checked: settings.displayMode === 'selected' && active.size === 1 && displays.some((d) => d.primary && active.has(d.id)),
      click: () => applySettings(Settings.selectPrimaryDisplay(settings, displays)),
    },
    { type: 'separator' },
    ...displays.map((d) => ({
      label: d.label || `${d.internal ? 'Built-in' : 'Display'} ${d.width}×${d.height}`,
      type: 'checkbox',
      checked: active.has(d.id),
      click: () => setDisplayEnabled(d.id, !active.has(d.id)),
    })),
  ];

  const template = [
    { label: 'SnowScreen', enabled: false },
    {
      label: Settings.describeSchedule(settings, Date.now()),
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Snow is falling',
      type: 'checkbox',
      checked: settings.enabled,
      accelerator: 'CmdOrCtrl+Alt+S',
      click: () => toggleEnabled(),
    },
    {
      label: 'Waterfall cursor mode',
      type: 'checkbox',
      checked: settings.waterfallMode,
      ...(settings.waterfallShortcut ? { accelerator: settings.waterfallShortcut } : {}),
      click: () => toggleWaterfall(),
    },
    {
      label: 'Intensity',
      submenu: Settings.INTENSITIES.map((value) => ({
        label: value[0].toUpperCase() + value.slice(1),
        type: 'radio',
        checked: settings.intensity === value,
        click: () => setIntensity(value),
      })),
    },
    { label: 'Screens', submenu: screenItems },
    {
      label: 'Audio',
      submenu: [
        {
          label: 'Sound effects',
          type: 'checkbox',
          checked: settings.soundEnabled,
          click: () => applySettings({ ...settings, soundEnabled: !settings.soundEnabled }),
        },
        {
          label: 'SFX level',
          submenu: [0, 25, 50, 75, 100].map((v) => ({
            label: v === 0 ? 'Mute (0%)' : `${v}%`,
            type: 'radio',
            checked: settings.sfxVolume === v,
            click: () => applySettings({ ...settings, soundEnabled: v > 0, sfxVolume: v }),
          })),
        },
        { type: 'separator' },
        {
          label: 'Winter music',
          type: 'checkbox',
          checked: settings.musicEnabled,
          click: () => applySettings({ ...settings, musicEnabled: !settings.musicEnabled }),
        },
        {
          label: 'Music level',
          submenu: [0, 25, 50, 75, 100].map((v) => ({
            label: v === 0 ? 'Mute (0%)' : `${v}%`,
            type: 'radio',
            checked: settings.musicVolume === v,
            click: () => applySettings({ ...settings, musicEnabled: v > 0, musicVolume: v }),
          })),
        },
        {
          label: 'Wind breeze level',
          submenu: [0, 25, 50, 75, 100].map((v) => ({
            label: v === 0 ? 'Mute (0%)' : `${v}%`,
            type: 'radio',
            checked: settings.breezeVolume === v,
            click: () => applySettings({ ...settings, breezeVolume: v }),
          })),
        },
      ],
    },
    { type: 'separator' },
    {
      label: 'Settings…',
      accelerator: 'CmdOrCtrl+Alt+,',
      click: () => openSettings(),
    },
    {
      label: 'Shovel it all away',
      accelerator: 'CmdOrCtrl+Alt+C',
      click: () => clearSnow(),
    },
    ...(app.isPackaged
      ? [
          {
            label: 'Launch at login',
            type: 'checkbox',
            checked: !!app.getLoginItemSettings().openAtLogin,
            click: (item) => {
              try {
                app.setLoginItemSettings({ openAtLogin: item.checked });
              } catch (err) {
                log('login item setting failed:', err);
              }
            },
          },
        ]
      : []),
    { type: 'separator' },
    { label: IS_MAC ? 'Quit SnowScreen' : 'Quit', role: 'quit' },
  ];

  tray.setContextMenu(Menu.buildFromTemplate(template));
  const count = overlays.size;
  tray.setToolTip(
    `SnowScreen — ${settings.enabled ? settings.intensity : 'off'} · ${count} screen${count === 1 ? '' : 's'}`
  );
}

function createTray() {
  const iconPath = path.join(__dirname, '..', 'assets', IS_MAC ? 'trayTemplate.png' : 'tray.png');
  let image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) image = nativeImage.createEmpty();
  if (IS_MAC) {
    image.setTemplateImage(true);
    image = image.resize({ width: 18, height: 18 });
  } else {
    image = image.resize({ width: 16, height: 16 });
  }
  tray = new Tray(image);
  tray.setToolTip('SnowScreen');
  rebuildTray();
  tray.on('click', () => {
    if (IS_WIN) tray.popUpContextMenu();
  });
}

/* ---------------------------------------------------------- settings window */

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    if (IS_MAC) app.focus({ steal: true });
    settingsWin.show();
    settingsWin.focus();
    return settingsWin;
  }

  settingsWin = new BrowserWindow({
    width: 740,
    height: 600,
    minWidth: 660,
    minHeight: 500,
    show: false,
    title: 'SnowScreen Settings',
    backgroundColor: '#0b0d14',
    resizable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    ...(IS_MAC
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 16 } }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload-settings.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  settingsWin.setMenuBarVisibility(false);
  settingsWin.loadFile(path.join(__dirname, '..', 'renderer', 'settings.html'));
  settingsWin.once('ready-to-show', () => {
    if (IS_MAC) app.focus({ steal: true });
    settingsWin.show();
    if (process.env.SNOWSCREEN_SHOT_SETTINGS) {
      captureWindow(
        settingsWin,
        process.env.SNOWSCREEN_SHOT_SETTINGS,
        Number(process.env.SNOWSCREEN_SHOT_SETTINGS_DELAY || 2500)
      );
    }
  });
  settingsWin.webContents.on('did-finish-load', () => {
    send(settingsWin, 'settings:update', { ...settings });
    send(settingsWin, 'displays:update', displayInfo());
  });
  settingsWin.on('closed', () => {
    settingsWin = null;
  });
  return settingsWin;
}

function registerIpc() {
  ipcMain.handle('settings:get', () => ({ ...settings }));
  ipcMain.handle('settings:set', (_event, next) => {
    applySettings(next);
    return { ...settings };
  });
  ipcMain.handle('displays:get', () => displayInfo());
  ipcMain.handle('window:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) win.close();
    return true;
  });
  ipcMain.handle('app:quit', () => {
    app.quit();
    return true;
  });
}

/* -------------------------------------------------------------------- boot */

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

if (!app.requestSingleInstanceLock()) {
  log('another instance is already running - quitting');
  app.quit();
} else {
  app.on('second-instance', () => {
    // Already running: open the settings so the click does something visible.
    openSettings();
  });

  app.whenReady()
    .then(() => {
      log('ready', process.platform, process.versions.electron);
      loadSettings();
      if (IS_MAC && app.dock) app.dock.hide(); // menu bar app, no dock icon
      registerIpc();
      // A tray failure must never cost us the snow itself.
      try {
        createTray();
      } catch (err) {
        log('tray failed:', err);
      }
      rebuildWindows();
      startWindowInfo();

      const onDisplayChange = () => {
        rebuildWindows();
        const all = screen.getAllDisplays();
        for (const [id, { win }] of overlays) {
          const display = all.find((d) => d.id === id);
          if (display) send(win, 'display', { topInset: topInsetFor(display), primary: display.id === primaryId() });
        }
        send(settingsWin, 'displays:update', displayInfo());
        rebuildTray();
      };
      screen.on('display-added', onDisplayChange);
      screen.on('display-removed', onDisplayChange);
      screen.on('display-metrics-changed', onDisplayChange);

      const broadcastAudio = (cmd) => {
        for (const { win } of overlays.values()) send(win, 'command', cmd);
      };
      // Nothing should be drawn or heard over a locked or sleeping screen.
      powerMonitor.on('lock-screen', () => {
        setVisible(false);
        broadcastAudio('pauseAudio');
      });
      powerMonitor.on('unlock-screen', () => {
        setVisible(settings.enabled);
        broadcastAudio('resumeAudio');
      });
      powerMonitor.on('suspend', () => {
        setVisible(false);
        broadcastAudio('pauseAudio');
      });
      powerMonitor.on('resume', () => {
        setVisible(settings.enabled);
        broadcastAudio('resumeAudio');
      });

      registerShortcuts();

      app.on('activate', () => {
        if (overlays.size === 0) rebuildWindows();
      });

      if (process.env.SNOWSCREEN_OPEN_SETTINGS === '1') openSettings();
    })
    .catch((err) => log('boot failed:', err));

  app.on('before-quit', () => {
    shuttingDown = true;
    if (tickTimer) clearInterval(tickTimer);
    stopWindowInfo();
    globalShortcut.unregisterAll();
    destroyOverlays();
  });

  // Tray-only app: closing the settings window must not quit.
  app.on('window-all-closed', (event) => {
    if (!shuttingDown) event.preventDefault();
  });
}
