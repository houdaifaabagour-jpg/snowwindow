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
| **Piles up** | A drift grows along the bottom of the screen, slumping to a natural slope and running down into the screen corners. |
| **On your windows** | Snow settles along the top edge of each window in front, and slides off when you move or shake one. |
| **Buried** | After ~20s of no input the storm builds; a few minutes later the drift has climbed up the screen and a white haze closes in. |
| **Shovelled** | Moving the pointer through the snow digs it out in a swath, throws powder that lands again, and leaves a trench that holds its walls for a few seconds before relaxing. |
| **Thaws** | Coming back from a deep snow day melts the drift back down (`Thaw when you come back`). |
| **Never in the way** | The window ignores every click. Drag, scroll, click through it as if it were not there. |
| **Not over full screen** | A window that hides the menu bar (a full-screen app, a film, a game) is left completely clear. |
| **Sleeps** | Hidden while the screen is locked or the machine sleeps. |

Multiple displays: one overlay per screen, each with its own drift.

## Settings

`⌘,` (or **Settings…** in the menu) opens the settings window:

- **Snow** — on/off, intensity, fall speed (0.3× – 3×), snow day while away and how long
  it takes to reach a full snow day, thaw on return, slow melt, snow on window tops.
- **Screens** — one checkbox per display, with its real name and resolution; plus
  *All screens* and *Main only*. Turn one off and nothing is drawn on it at all.
- **Schedule** — *Stop snowing at* a date and time, with `+30 min`, `+1 h`, `+2 h`,
  `Tonight 23:00`, `Tomorrow 08:00`. It is one-shot: when it fires, snow goes off and stays off.

Everything saves as you change it — there is no Save button.

The tray keeps the quick ones: pause (`⌘⌥S`), intensity, screens, clear (`⌘⌥C`), settings (`⌘,`).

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

Snow on windows comes from a tiny helper that lists the on-screen windows and their
rectangles (`native/windowinfo.swift`, built to `build/windowinfo`; PowerShell on Windows):

- Only windows that touch the display, never our own overlay.
- **Full-screen windows are skipped** — on macOS the test is "its top edge is above the
  menu bar", i.e. the clock and battery are hidden; on Windows it is "it covers the whole
  display". Nothing is drawn over a film, a game or a full-screen app.
- **The menu bar strip stays clear.** Each display reports the height of its system strip
  (the menu bar, `workArea.y`), and snow may only settle where it fits under it: a window
  whose top edge is less than `LEDGE_HEADROOM` (10px) below the bar collects nothing at
  all, and any cap is clamped so it can never reach the clock, Wi-Fi or battery. Flakes
  still fall over the bar; only accumulation is excluded.
- **Only the front window counts.** Every window carries its depth (the order
  `CGWindowListCopyWindowInfo` / `EnumWindows` return, front to back), and each column of a
  window's top edge is marked covered when a window in front of it overlaps that column.
  Covered columns collect no snow and are not drawn.
- A window moved gently carries its snow; a jolt (over ~800 px/s) sheds it, and closing or
  minimising a window drops the whole cap as an avalanche of lumps that fall to the window
  below or to the drift at the bottom.
- Snow on a window top is shovelled with the pointer exactly like the drift at the bottom:
  sweep along the edge and it is brushed off.

The maths lives in `renderer/snow-math.js` with no DOM dependency, so it is unit tested in Node.

```bash
npm test
```

## Dev flags

```bash
npm run native                                    # rebuild the macOS window enumerator (swiftc)
SNOWSCREEN_DEMO=1 npm start                       # force a full snow day (ignore real idle time)
SNOWSCREEN_SHOT=/tmp/shot.png npm start           # save what the overlay is drawing after 3.5s
SNOWSCREEN_SHOT_DELAY=8000 SNOWSCREEN_SHOT=...    # ...after 8s
SNOWSCREEN_LOG=/tmp/snowscreen.log npm start      # main-process log to file
SNOWSCREEN_OPEN_SETTINGS=1 SNOWSCREEN_SHOT_SETTINGS=/tmp/prefs.png npm start
SNOWSCREEN_SHOT_SCROLL=1                          # scroll before capturing the settings window
node scripts/preview-drift.js /tmp/drift.png      # render the drift heightmap offline
```

`preview-drift.js` runs the real growth/slump/shovel maths and paints the result, which is how the
drift shape is checked without a display.

## Known limits / next

- **Not verified on Windows yet** — the Windows code path is the same Electron APIs, but it has not
  been run on a Windows machine, and `native/windowinfo.ps1` (window tops) has never executed.
  The CI workflow builds the installer; window tops should be checked first on real hardware.
- **Window tops work on macOS only for now.** The Windows enumerator is written but unproven.
- **No "behind windows" mode.** The snow always sits on top of every window, never between them.
- **Partially covered edges are cut, not clipped smoothly** — a covered stretch drops to zero
  height, which is correct but can look abrupt on a very small occluder.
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
