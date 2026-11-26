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
const {
  app,
  BrowserWindow,
  screen,
  powerMonitor,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
} = require('electron');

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

const DEFAULTS = {
  enabled: true,
  intensity: 'medium', // light | medium | blizzard
  snowDay: true, // bury the screen while idle
  thawOnReturn: true, // melt the deep drift back down when you come back
  melt: false, // always melt slowly
  idleDelaySec: 20, // grace period before "away" starts
  growSeconds: 210, // away time to reach a full snow day
};

const INTENSITIES = ['light', 'medium', 'blizzard'];
const WINDOW_OPTS = { show: false };

let settings = { ...DEFAULTS };
/** @type {Map<number, {win: BrowserWindow, bounds: Electron.Rectangle}>} */
const overlays = new Map();
let tray = null;
let tickTimer = null;
let shuttingDown = false;

/* ------------------------------------------------------------------ config */

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8');
    settings = { ...DEFAULTS, ...JSON.parse(raw) };
  } catch (_) {
    settings = { ...DEFAULTS };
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
    ...WINDOW_OPTS,
    x,
    y,
    width,
    height,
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
    if (DEMO) send(win, 'command', 'demo');
    if (DEMO && display.id === primaryId()) maybeCapture(win);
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

// Dev helper: SNOWSCREEN_SHOT=/path/out.png dumps what the overlay is drawing.
function maybeCapture(win) {
  const out = process.env.SNOWSCREEN_SHOT;
  if (!out) return;
  const delay = Number(process.env.SNOWSCREEN_SHOT_DELAY || 3500);
  setTimeout(async () => {
    try {
      const image = await win.webContents.capturePage();
      fs.writeFileSync(out, image.toPNG());
      const size = image.getSize();
      log(`captured ${size.width}x${size.height} -> ${out}`);
    } catch (err) {
      log('capture failed', err);
    }
  }, delay);
}

function send(win, channel, payload) {
  if (!win || win.isDestroyed() || !win.webContents || win.webContents.isDestroyed()) return;
  win.webContents.send(channel, payload);
}

function broadcast(channel, payload) {
  for (const { win } of overlays.values()) send(win, channel, payload);
}

function broadcastSettings() {
  broadcast('settings', { ...settings });
  rebuildTray();
}

function destroyOverlays() {
  for (const { win } of overlays.values()) {
    if (!win.isDestroyed()) win.destroy();
  }
  overlays.clear();
}

function rebuildWindows() {
  if (shuttingDown) return;
  const displays = screen.getAllDisplays();
  const wanted = new Set(displays.map((d) => d.id));
  for (const [id, { win }] of overlays) {
    if (!wanted.has(id)) {
      if (!win.isDestroyed()) win.destroy();
      overlays.delete(id);
    }
  }
  for (const display of displays) {
    if (!overlays.has(display.id)) createOverlay(display);
  }
  startTick();
}

function setVisible(visible) {
  for (const { win } of overlays.values()) {
    if (win.isDestroyed()) continue;
    if (visible) {
      win.setAlwaysOnTop(true, 'screen-saver');
      win.showInactive();
    } else {
      win.hide();
    }
  }
}

/* -------------------------------------------------------------- simulation */

function startTick() {
  if (tickTimer) clearInterval(tickTimer);
  const now = Date.now();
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
        drift: Date.now() - now,
      });
    }
  }, 33);
}

/* -------------------------------------------------------------------- tray */

function toggleEnabled() {
  settings.enabled = !settings.enabled;
  saveSettings();
  setVisible(settings.enabled);
  broadcastSettings();
}

function clearSnow() {
  broadcast('command', 'clear');
}

function setIntensity(value) {
  if (!INTENSITIES.includes(value)) return;
  settings.intensity = value;
  saveSettings();
  broadcastSettings();
}

function toggleFlag(key) {
  settings[key] = !settings[key];
  saveSettings();
  broadcastSettings();
}

function rebuildTray() {
  if (!tray) return;
  const check = (on) => (on ? '✓' : ' ');

  const template = [
    { label: 'SnowScreen', enabled: false },
    { type: 'separator' },
    {
      label: 'Snow is falling',
      type: 'checkbox',
      checked: settings.enabled,
      accelerator: 'CmdOrCtrl+Alt+S',
      click: () => toggleEnabled(),
    },
    { type: 'separator' },
    {
      label: 'Intensity',
      submenu: INTENSITIES.map((value) => ({
        label: value[0].toUpperCase() + value.slice(1),
        type: 'radio',
        checked: settings.intensity === value,
        click: () => setIntensity(value),
      })),
    },
    {
      label: 'Snow day while away',
      type: 'checkbox',
      checked: settings.snowDay,
      click: () => toggleFlag('snowDay'),
    },
    {
      label: 'Thaw when you come back',
      type: 'checkbox',
      checked: settings.thawOnReturn,
      click: () => toggleFlag('thawOnReturn'),
    },
    {
      label: 'Melt slowly',
      type: 'checkbox',
      checked: settings.melt,
      click: () => toggleFlag('melt'),
    },
    { type: 'separator' },
    {
      label: 'Shovel it all away',
      accelerator: 'CmdOrCtrl+Alt+C',
      click: () => clearSnow(),
    },
    { type: 'separator' },
    { label: IS_MAC ? 'Quit SnowScreen' : 'Quit', role: 'quit' },
  ];

  tray.setContextMenu(Menu.buildFromTemplate(template));
  tray.setToolTip(`SnowScreen — ${settings.enabled ? settings.intensity : 'paused'}${check(settings.enabled)}`);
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

/* -------------------------------------------------------------------- boot */

if (!app.requestSingleInstanceLock()) {
  log('another instance is already running - quitting');
  app.quit();
} else {
  app.on('second-instance', () => {
    // Already running: just make sure the snow is on screen.
    setVisible(settings.enabled);
  });

  app.whenReady().then(() => {
    log('ready', process.platform, process.versions.electron);
    loadSettings();
    if (IS_MAC && app.dock) app.dock.hide(); // menu bar app, no dock icon
    // A tray failure must never cost us the snow itself.
    try {
      createTray();
    } catch (err) {
      log('tray failed:', err);
    }
    rebuildWindows();

    screen.on('display-added', rebuildWindows);
    screen.on('display-removed', rebuildWindows);
    screen.on('display-metrics-changed', rebuildWindows);

    // Nothing should be drawn over a locked or sleeping screen.
    powerMonitor.on('lock-screen', () => setVisible(false));
    powerMonitor.on('unlock-screen', () => setVisible(settings.enabled));
    powerMonitor.on('suspend', () => setVisible(false));
    powerMonitor.on('resume', () => setVisible(settings.enabled));

    globalShortcut.register('CommandOrControl+Alt+S', toggleEnabled);
    globalShortcut.register('CommandOrControl+Alt+C', clearSnow);

    app.on('activate', () => {
      if (overlays.size === 0) rebuildWindows();
    });
  }).catch((err) => log('boot failed:', err));

  app.on('before-quit', () => {
    shuttingDown = true;
    if (tickTimer) clearInterval(tickTimer);
    globalShortcut.unregisterAll();
    destroyOverlays();
  });

  // Tray-only app: closing every window must not quit.
  app.on('window-all-closed', (event) => {
    if (!shuttingDown) event.preventDefault();
  });
}
