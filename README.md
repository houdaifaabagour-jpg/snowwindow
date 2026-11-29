<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/snowscreen-horizontal-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/brand/snowscreen-horizontal-color.svg" />
  <img src="assets/brand/snowscreen-horizontal-color.svg" alt="SnowScreen" width="340" />
</picture>

<p>
  <strong>Desktop winter weather, window snow caps, animated companions, waterfall cursor &amp; ambient audio.</strong><br/>
  Cross-platform, one codebase: <strong>macOS</strong> (menu bar app) and <strong>Windows</strong> (tray app).
</p>

<img src="assets/readme-hero.jpg" alt="SnowScreen desktop winter scene with snow-capped windows, waterfall cursor, sleigh and companions" width="100%" />

</div>

---

## What SnowScreen Does

| Feature | How it works |
|---|---|
| **Snowfall & Drifts** | Flakes sway in gentle gusts and pile into soft cel-shaded drifts with natural talus slopes and rounded screen corners. |
| **Window & Icon Snow Caps** | Draped snow caps with hanging drips settle on open windows and desktop icons, carry on gentle moves, and cascade off when shaken or closed. |
| **Animated Companions** | Pixel-art penguin, reindeer, polar bear, snow cannon, window-ledge owl, snowmen built on still windows, and a flying sleigh with magic sparks. |
| **Auto-Clearing Snowplow** | Drives across deep bottom drifts to carve paths and climb hills when accumulation crosses your threshold. |
| **Waterfall Cursor (`Ctrl/Cmd+Alt+W`)** | Turns your mouse into a pouring **Aqua**, **Warm**, or **Aurora** waterfall stream that rapidly melts drifts, window caps, icicles, and frost. |
| **Idle Frost & Icicles** | Prolonged stillness builds frosted screen corners, window icicles, and subtle aurora glow; returning thaws the storm or lets you shatter ice. |
| **Winter Audio & Music** | Includes the custom **"Winter Snowfall Ambient"** FlowMusic soundtrack, generative Celesta chimes, sleigh bells, ice tinkle, shovel crunch, and waterfall flow. |
| **Always Out of Your Way** | Click-through (`setIgnoreMouseEvents`), leaves full-screen apps/games clear, and pauses automatically on lock screen or sleep. |

---

## Control Panel

<div align="center">
  <img src="assets/settings-preview.png" alt="SnowScreen Settings Control Panel with live preview and tabbed controls" width="540" />
</div>

Open settings anytime via **Settings…** in the tray/menu bar (`Ctrl/Cmd+Alt+,`):

- **Snow & Windows** — intensity (`Light`, `Medium`, `Blizzard`), fall speed, drift height, snow-day idle timer, thaw on return, window & desktop icon cap thickness.
- **Atmosphere** — toggle companions, motion speed, snowplow auto-clear threshold, window snowmen, idle frost & icicles, and particle physics (`Gentle`, `Floaty`, `Lively`).
- **Waterfall & Audio** — customize waterfall style (`Aqua`, `Warm`, `Aurora`), stream width, melt speed, record a custom global toggle shortcut, and independently balance **SFX master**, **Sleigh bells & cannon**, **Ice shatter**, **Shovel & waterfall**, **Music**, and **Winter breeze** volumes (`FlowMusic`, `Music Box`, or `Both`).
- **Screens & Timer** — enable per display or set a one-shot stop timer (`+30 min`, `+1 h`, `+2 h`, `Tonight 23:00`, `Tomorrow 08:00`).

Everything saves immediately — no Save button required.

---

## Quick Start (Run Directly from the Repo)

```bash
git clone https://github.com/houdaifaabagour-jpg/snowwindow.git
cd snowwindow
npm install
npm start
```

- Works out of the box on **Windows 10/11** and **macOS (Apple Silicon & Intel)**.
- On `npm install`, `postinstall` automatically compiles the universal macOS helper (`build/windowinfo`) if Xcode Command Line Tools are installed; otherwise SnowScreen falls back smoothly to macOS's built-in `CoreGraphics` JXA helper.
- **macOS Desktop Icons (optional):** snow on open windows works with zero permissions; to also drape snow on Finder desktop icons, allow Accessibility access for Terminal / SnowScreen in *System Settings → Privacy & Security → Accessibility*.

For an instant snow-day preview without waiting for idle time:

```bash
npm run demo
```

### Shortcuts

| Action | Default Shortcut |
|---|---|
| Toggle snow on / off | `Ctrl+Alt+S` / `Cmd+Alt+S` |
| Toggle Waterfall cursor mode | `Ctrl+Alt+W` / `Cmd+Alt+W` *(customizable)* |
| Shovel everything away | `Ctrl+Alt+C` / `Cmd+Alt+C` |
| Open Settings | `Ctrl+Alt+,` / `Cmd+Alt+,` |

---

## Build Installers

```bash
npm run dist:win   # Windows NSIS installer + portable exe (dist/)
npm run dist:mac   # macOS DMG + ZIP (run on macOS)
```

`.github/workflows/build.yml` builds both **macOS** and **Windows** artifacts on GitHub runners on `v*` tags.

---

## Architecture & Testing

- **Main process (`src/main.js`)** — spawns one frameless, transparent, click-through `BrowserWindow` per enabled display, manages tray menu, global shortcuts, power events, and native window enumeration (`native/windowinfo.swift` on macOS, `native/windowinfo.ps1` on Windows).
- **Simulation (`renderer/snow.js`, `renderer/snow-math.js`)** — 6 px column heightmap with talus slump, uncovered-segment window caps, waterfall melting, and sprite-based flakes at 60 fps.
- **Companions (`renderer/atmosphere.js`)** — SVG-rendered characters and smooth velocity-steered flight/landing state machines.
- **Audio (`renderer/sound.js`)** — primary-display-only Web Audio synthesizer + seamless Ogg Vorbis soundtrack loop (`assets/audio/winter-snowfall.ogg`).

Run the automated test suite (`63` unit & simulation tests):

```bash
npm test
```

## Brand Identity

<div align="center">
  <img src="assets/brand/presentation-board.png" alt="SnowScreen Frosted Window brand identity in use across GitHub README, app icon, website, terminal, and social mockups" width="100%" />
</div>

Full SVG/PNG logo variants, favicons, colour specs (`#0D1F3C`, `#62B4FF`, `#FFFFFF`), and usage rules live in [assets/brand/BRAND_GUIDELINES.md](assets/brand/BRAND_GUIDELINES.md).

---

## License

MIT — independent implementation.
