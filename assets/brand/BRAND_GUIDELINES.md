# SnowScreen — Brand & Logo Guidelines

> Official visual identity built for **SnowScreen** (Direction **A · Frosted Window**).

---

## 1. Concept & Mark
- **Idea:** A rounded desktop application window whose header swells into a wavy snow cap, framing a crisp 6-point winter crystal.
- **Files in `assets/brand/`:**
  - **Symbol:** `snowscreen-symbol-color.svg` (light surfaces), `snowscreen-symbol-dark.svg` (dark surfaces, optically thinned for irradiation), `snowscreen-symbol-black.svg`, `snowscreen-symbol-white.svg`, `snowscreen-symbol-mono-0d1f3c.svg`.
  - **Small sizes (16–32 px):** `snowscreen-symbol-small.svg` / `snowscreen-symbol-favicon.svg` (uses a bolder 4-point diamond star and thicker bezel).
  - **Horizontal lockup:** `snowscreen-horizontal-color.svg` · `snowscreen-horizontal-dark.svg` · `snowscreen-horizontal-black.svg` · `snowscreen-horizontal-white.svg`.
  - **Stacked lockup:** `snowscreen-stacked-color.svg` · `snowscreen-stacked-dark.svg` · `snowscreen-stacked-black.svg` · `snowscreen-stacked-white.svg`.
  - **Wordmark:** Built from custom geometric `<path>` letterforms — zero font dependencies.
  - **App & Web Icons:** `snowscreen-symbol-app-icon.svg`, `favicon.ico`, `favicon-16.png`, `favicon-32.png`, `favicon-48.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `maskable-512.png`, `site.webmanifest`.

---

## 2. Clear Space
Keep an unobstructed zone of **`1 × C`** around all sides of any lockup or symbol, where **`C` = height of the central 6-point crystal** (roughly `80` units on the `256` grid, or ~30% of symbol height).

---

## 3. Minimum Size

| Variant | Screen Minimum | Notes |
|---|---|---|
| Horizontal lockup | `120 px` wide | Keep wordmark legible |
| Stacked lockup | `72 px` wide | Best for cards and social avatars |
| Full symbol | `24 px` | Standard UI icons |
| Small-size cut (`-small` / `-favicon`) | `16 px` | Required for 16 px favicons & 22 px tray icons |

---

## 4. Colour Palette

| Role | Name | HEX | RGB | Usage |
|---|---|---|---|---|
| Primary Ink | **Midnight Ink** | `#0D1F3C` | `13, 31, 60` | Light-mode window frame, wordmark, app-icon tile background |
| Accent | **Glacier Ice** | `#62B4FF` | `98, 180, 255` | Central snow crystal, active UI highlights |
| Reversed Ink | **Pure Snow** | `#FFFFFF` | `255, 255, 255` | Dark-mode window frame, wordmark, app-icon foreground |
| Canvas Dark | **Winter Night** | `#0A101B` | `10, 16, 27` | Settings window background |
| Canvas Light | **Soft Paper** | `#F7F7F4` | `247, 247, 244` | Presentation & light documentation surfaces |

### Approved Combinations
- **Light backgrounds (`#FFFFFF` / `#F7F7F4`):** `*-color.svg` (`#0D1F3C` + `#62B4FF`) or `*-black.svg`.
- **Dark backgrounds (`#0D1F3C` / `#0A101B`):** `*-dark.svg` (`#FFFFFF` + `#62B4FF`) or `*-white.svg`.
- **System tray / macOS template icon:** `assets/trayTemplate.png` (black monochrome silhouette) & `assets/tray.png` (white monochrome silhouette).

---

## 5. Do's & Don'ts
- **Do** use `*-dark.svg` on dark backgrounds so optical thinning keeps proportions crisp.
- **Do** switch to `snowscreen-symbol-small.svg` / `favicon-16.png` at `16–22 px`.
- **Don't** stretch, squash, rotate, or add drop shadows/glows to the SVG masters.
- **Don't** retype `"SNOWSCREEN"` in another font — always use the outlined lockup files.
- **Don't** place `#0D1F3C` dark marks directly on `#0A101B` / `#0D1F3C` without switching to the reversed `*-dark.svg` variant.
