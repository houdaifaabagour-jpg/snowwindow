# SnowScreen

Snow falls over your desktop. Leave the machine alone and it keeps falling until the screen is
buried. Move the mouse and you shovel: the snow parts under the cursor, powder flies, and the drift
you dug through stays dug.

Cross-platform, one codebase: **macOS** (menu bar app) and **Windows** (tray app).

Built to match the app in the reel — *CozyMac*'s "snow day" mode — but on Windows as well, which
CozyMac does not do.

## Run it

```bash
npm install
npm run icons     # first time only: generates the tray + app icons
npm start
```

The snow appears immediately. The app has no window, no dock icon and no taskbar button: it lives in
the menu bar (macOS) or the system tray (Windows).

## Build installers

```bash
npm run dist:mac   # dist/SnowScreen-*.dmg + .zip   (run on macOS)
npm run dist:win   # dist/SnowScreen Setup *.exe   (run on Windows, or let CI do it)
```

Building the Windows installer **from macOS** needs Wine, which electron-builder does not bundle.
`.github/workflows/build.yml` builds both platforms on GitHub runners on every `v*` tag and uploads
the artifacts — that is the path that works with no local setup.

The macOS build is unsigned by default. For distribution you need a Developer ID certificate plus
notarization, otherwise Gatekeeper warns on first launch.

## What it does

| | |
|---|---|
| **Falls** | Every flake keeps its own fall speed and sways in a slow wind that gusts. |
| **Piles up** | A drift grows along the bottom of the screen, slumping to a natural slope. |
| **Buried** | After ~20s of no input the storm builds; a few minutes later the drift has climbed up the screen and a white haze closes in. |
| **Shovelled** | Moving the pointer through the snow digs it out in a swath, throws powder that lands again, and leaves a trench that holds its walls for a few seconds before relaxing. |
| **Thaws** | Coming back from a deep snow day melts the drift back down (`Thaw when you come back`). |
| **Never in the way** | The window ignores every click. Drag, scroll, click through it as if it were not there. |
| **Sleeps** | Hidden while the screen is locked or the machine sleeps. |

Multiple displays: one overlay per screen, each with its own drift.

## Menu bar / tray

- **Snow is falling** — pause everything (`⌘⌥S`)
- **Intensity** — light / medium / blizzard
- **Snow day while away** — the idle burial
- **Thaw when you come back** — melt the deep drift on return
- **Melt slowly** — always melt, never accumulates
- **Shovel it all away** — clear instantly (`⌘⌥C`)

Settings persist to `~/Library/Application Support/SnowScreen/settings.json`
(`%APPDATA%\SnowScreen\settings.json` on Windows).

## How it works

The overlay is a single frameless, transparent, focus-less, click-through `BrowserWindow` per
display (`focusable: false` + `setIgnoreMouseEvents(true, { forward: true })`), pinned above
everything with `setAlwaysOnTop(true, 'screen-saver')`.

The simulation is a heightmap: one float per 6 CSS px column holds the settled snow depth.

- **Flakes** fall and, when they reach the local surface, add a little to that column.
- **Growth** is a rate per column, eased as the column approaches its cap, so the drift never
  overshoots and the way it fills looks like snow rather than a rising bar.
- **Slump** enforces a talus angle: snow that is too steep slides sideways. This is what gives the
  long soft crests.
- **Idle** comes from `powerMonitor.getSystemIdleTime()` — system-wide, no permissions needed — and
  ramps 0→1 between 20s and ~3.5 min away. The cap and the growth rate scale with it, so the
  screen goes from a bank at the bottom (13% of the screen) to fully buried.
- **Shovel** takes a circular bite out of the columns under the pointer, weighted by distance from
  the centre, by how close the pointer is to the snow surface, and by pointer speed. Removed snow
  becomes powder with the pointer's velocity. Touched columns carry a short "hold" that overrides
  slump, so the trench does not collapse the next frame.
- **Flakes are sprites**, not arcs: up to 2800 per display at 60 fps.

The maths lives in `renderer/snow-math.js` with no DOM dependency, so it is unit tested in Node.

```bash
npm test
```

## Dev flags

```bash
SNOWSCREEN_DEMO=1 npm start                       # force a full snow day (ignore real idle time)
SNOWSCREEN_SHOT=/tmp/shot.png npm start           # save what the overlay is drawing after 3.5s
SNOWSCREEN_SHOT_DELAY=8000 SNOWSCREEN_SHOT=...    # ...after 8s
SNOWSCREEN_LOG=/tmp/snowscreen.log npm start      # main-process log to file
node scripts/preview-drift.js /tmp/drift.png      # render the drift heightmap offline
```

`preview-drift.js` runs the real growth/slump/shovel maths and paints the result, which is how the
drift shape is checked without a display.

## Known limits / next

- **Not verified on Windows yet** — the Windows code path is the same Electron APIs, but it has not
  been run on a Windows machine. The CI workflow builds the installer.
- **No "behind windows" mode.** The snow always sits on top. Snow that settles on *window tops*
  needs window geometry (`CGWindowListCopyWindowInfo` on macOS, `GetWindowRect` enumeration on
  Windows) — the next feature if it should match CozyMac more closely.
- **Not hidden from screenshots.** `setContentProtection(true)` would do it; not wired up.
- **Full-screen games** on Windows draw above a topmost window, so the snow disappears there.
- Launch at login is not implemented (tray checkbox would be two lines with
  `app.setLoginItemSettings`).
- Bundle is ~270 MB because it ships all of Electron. Tauri would cut that to a few MB if that
  matters.

## Licensing note

The reel is **CozyMac** (macOS only, $9.99, 200k+ users). **Snowhush** is an open-source app doing
something similar on Mac/Windows/Linux, but it is licensed **PolyForm Noncommercial 1.0.0** — you can
use and change it, you cannot sell it or a product built on it. This project shares no code with
either; it is an independent implementation, MIT licensed.
