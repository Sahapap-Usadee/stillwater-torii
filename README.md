<div align="center">

<img src="assets/logo.svg" alt="Stillwater Torii emblem" width="84" height="84" />

# Stillwater Torii

**Paired Light and Dark seaside shrine theme, Stillwater Studio Side Pane, and native macOS floating companion for Google Antigravity.**

[![Release](https://img.shields.io/github/v/release/Sahapap-Usadee/stillwater-torii?color=a44030)](https://github.com/Sahapap-Usadee/stillwater-torii/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-175969.svg)](LICENSE)
[![Contrast: WCAG AA](https://img.shields.io/badge/contrast-WCAG%20AA-1c6354.svg)](#color-palette-and-contrast)
[![Hooks: Zero-Token](https://img.shields.io/badge/hooks-Zero--Token-1d5b6f.svg)](#zero-token-lifecycle-and-privacy)

[Install](#install) · [Home & Chat](#home-and-chat-previews) · [Stillwater Studio](#stillwater-studio-side-pane) · [Floating Companion](#dynamic-sanctuary-floating-companion) · [Optical Motion](#optical-water-and-motion-detail) · [Palette](#color-palette-and-contrast) · [Live MP4](https://github.com/Sahapap-Usadee/stillwater-torii/releases/download/v4.1.0/stillwater-torii-live-toggle.mp4)

<br />

<img src="docs/preview-toggle-demo.webp" alt="Live screen recording of Stillwater Torii switching between Morning Low Tide (Light) and Moonlit Basalt (Dark) inside Google Antigravity" width="100%" />

*One install brings paired Morning Low Tide (Light) and Moonlit Basalt (Dark) across Home, Chat, the Stillwater Studio Side Pane, and the macOS floating companion. Download the [live toggle MP4 (4.8 MiB)](https://github.com/Sahapap-Usadee/stillwater-torii/releases/download/v4.1.0/stillwater-torii-live-toggle.mp4) or [full demo reel MP4 (6.8 MiB)](https://github.com/Sahapap-Usadee/stillwater-torii/releases/download/v4.1.0/stillwater-torii-demo.mp4) from release v4.1.0.*

</div>

## Overview

Stillwater Torii is a unified Light and Dark plugin for Google Antigravity. Everything ships in one bundle with one paired preset (**Morning Low Tide** for Light mode and **Moonlit Basalt** for Dark mode), keeping your Home view, Chat reading column, Stillwater Studio Side Pane, and native macOS floating companion synchronized as you switch appearance modes.

On Home and Chat, all visual subjects stay inside the upper 55 percent of the frame while koi paths curve around the greeting pill. The lower 40 percent fades into the UI surface color so the prompt composer rests cleanly without cutting across any artwork.

## Install

### Antigravity CLI

Install the complete suite (themes, Stillwater Studio Side Pane, zero-token hooks, and macOS floating companion) with one command:

```bash
agy plugin install https://github.com/Sahapap-Usadee/stillwater-torii
```

### Antigravity App and IDE

Clone the repository into your global Antigravity plugins directory.

**macOS and Linux**

```bash
git clone https://github.com/Sahapap-Usadee/stillwater-torii.git ~/.gemini/config/plugins/stillwater-torii
```

**Windows (PowerShell)**

```powershell
git clone https://github.com/Sahapap-Usadee/stillwater-torii.git "$env:USERPROFILE\.gemini\config\plugins\stillwater-torii"
```

### Quick start

1. Open Antigravity and go to **Plugins**, then **Installed**, then **Stillwater Torii**.
2. Under **Themes**, click **Apply** on **Stillwater Torii** (Light or Dark). Toggling appearance mode switches between Morning Low Tide and Moonlit Basalt.
3. Open **Stillwater Sanctuary** in the right Side Pane to inspect live context sparklines, burn-rate forecasts, session file and command footprints, the Focus Timer, and the offline Zen Soundscape.
4. On macOS, click the desktop icon in the Side Pane pond HUD (or **Launch Floating Companion** under the **Sanctuary** tab) to float the native companion above other apps.

To update a `git clone` installation, run `git -C ~/.gemini/config/plugins/stillwater-torii pull`.

## Home and Chat previews

### Home view

The Home view displays the animated 1080p shallow water scene in the upper half with koi paths routed around the center greeting pill, fading into `#f4f1e8` in Light mode and `#0d1520` in Dark mode behind the composer.

| Morning Low Tide (Light) | Moonlit Basalt (Dark) |
| :---: | :---: |
| <img src="docs/preview-home-light.webp" alt="Stillwater Torii Morning Low Tide Home view screenshot" width="100%" /> | <img src="docs/preview-home-dark.webp" alt="Stillwater Torii Moonlit Basalt Home view screenshot" width="100%" /> |

### Chat view and Prism syntax colors

The Chat view uses dedicated reframed 1080p `18.2 fps` backgrounds so the left margin shows weathered shrine stone steps (never cutting across the seated figure) and the right margin frames the stone lantern, lotus pads, and dedicated side-margin koi lanes. A stretch-safe animated SVG reading column (`chatColumn`) keeps prose, inline code, and fenced code blocks at WCAG AA contrast while framing the column with Seigaiha corner brackets, a swaying glass Furin wind chime, a quiet bottom-right Hanko seal, and rising petals or fireflies (honoring `prefers-reduced-motion`).

| Morning Low Tide (Light) | Moonlit Basalt (Dark) |
| :---: | :---: |
| <img src="docs/preview-chat-light.webp" alt="Stillwater Torii Morning Low Tide Chat view screenshot" width="100%" /> | <img src="docs/preview-chat-dark.webp" alt="Stillwater Torii Moonlit Basalt Chat view screenshot" width="100%" /> |

## Stillwater Studio (Side Pane)

<img src="docs/sidepane-light-dark.webp" alt="Stillwater Studio Side Pane showing Morning Low Tide Pulse, Moonlit Basalt Pulse with live context sparkline, and Moonlit Basalt Files session footprint" width="100%" />

Stillwater Studio pairs a full-bleed 2x Retina living pond stage with three developer-focused Mission Control tabs, all backed by read-only local telemetry with zero model token overhead:

- **Full-bleed 2x Retina shrine pond and Living Context Waterline.** Cropped directly from the 5K masters with wet river pebbles, painted lotus pads, Torii reflection, and an intact stone lantern down to `320px` pane width. Four 36-slice tangent-curved Nishikigoi (Kohaku, Taisho Sanke, Yamabuki Gold, and Platinum Ogon) swim alongside smooth blinking, 16-strip breeze hair, and pinpoint water fireflies. A 2px Context Waterline along the pond bottom shifts from sea-teal to amber (`65%`) and vermilion (`82%`) while the bottom glass pill shows live human-readable tool steps (`Edited pond-engine.js`) and an inline turn stopwatch without obstructing the artwork. Click the water to feed the koi, click the Maiden for whispers, or toggle the stone lantern (cooling firebox, stone bounce, and water reflection in Dark mode; toggling `komorebi` sunbeams in Light mode).
- **Pulse (Mission Control).** Plots a real-time SVG area sparkline of session context growth with a `75%` horizon line and vertical dashed markers for every `/compact` checkpoint. Calculates recent token burn rate (`+k/step`) and estimated steps left before compaction, turning into a one-click `Copy /compact` action when headroom gets tight. Summarizes cache hit ratio, cumulative cached tokens saved, generated output, turns, compactions, and a filtered zero-noise Live Activity feed (hiding internal housekeeping calls).
- **Files (Session Footprint).** Extracts every file edited, created, or read plus terminal commands run in the current session directly from the incremental transcript tail. Filter by **Changed** (`M`/`A` badges with touch counts), **Read** (`R`), or **Cmds** with one-click copy for any file path or shell command, plus a one-click **Handoff** button that copies a structured Markdown summary of modified files and context stats for PR descriptions, commit notes, or `/compact`.
- **Sanctuary (Deep-Work Studio).** Combines a compact `15m / 25m / 50m` **Focus Timer** with a glowing ember progress bar (synced live with the floating companion), an offline procedural **Zen Soundscape** (Shallow Tide, Glass Furin Chime, and Bamboo Shishi-odoshi Knock synthesized via Web Audio API with inline preview buttons), **Floating Companion** controls, and lightweight preferences.

## Dynamic Sanctuary (floating companion)

<img src="docs/overlay-morph-states.webp" alt="Dynamic Sanctuary macOS native floating overlay showing Dynamic Pill in Light and Dark modes, constant-height Command Drawer with Live Activity, Session Files, and Prompt Queue tabs, and Compact Jewels" width="100%" />

Built as a borderless native macOS Swift floating window (`NSPanel` + `WKWebView`), Dynamic Sanctuary stays visible across Spaces without stealing keyboard focus and mirrors Antigravity's Light and Dark appearance automatically. Instead of animating native `NSWindow` frame resizes (which causes WebKit reflow jitter and canvas flicker), it synchronizes screen-edge anchors and runs pure GPU spring transitions over a fixed-HiDPI pond canvas:

| State | Footprint | Capabilities |
| :--- | :---: | :--- |
| **Dynamic Pill** | `360 x 68` | Live human-readable agent step (`Edited StillwaterOverlay.swift`, `Reflecting`, `Task complete`), inline turn stopwatch, context progress meter, token count, burn-rate forecast (`~N left`), fixed-HiDPI Maiden/Koi jewel, and one-click buttons for Command Drawer, Jump to Antigravity, and Compact Jewel mode. |
| **Command Drawer** | `360 x 444` | Constant-height Mission HUD expanding away from the nearest screen edge with a GPU sliding 3-tab hub: **Live** (4-step filtered hook stream, one-click `/compact` jump highlighted when headroom gets low, and one-click `Copy Handoff` Markdown summary), **Files** (modified/created session files and terminal commands with one-click path or command copy from any app), and **Queue** (persistent next-prompt draft with native macOS `Cmd+C/V/A/Z`, one-click `+ Paste` via `NSPasteboard`, `Copy & Jump` on `Cmd+Enter`, and a horizontal pinned snippet strip), plus clickable telemetry tiles, a synced `15m / 25m / 50m` **Focus Timer** with ember progress bar, and a 3-control deck (`Maiden / Koi / Pulse`, `Sound`, `Ghost`). |
| **Compact Jewel** | `S` / `M` / `L` | Minimal circular desktop sentinel with three switchable styles: **Maiden** (live micro-pond framed by the context ring), **Koi** (open shallow-water koi pool), and **Liquid Pulse** (0 fps canvas-paused glass gauge). Optionally auto-reveals into the Pill for 5 seconds when a turn completes. |

## Zero-token lifecycle, performance, and privacy

Six lightweight lifecycle hooks in [`hooks.json`](hooks.json) (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `PostInvocation`, and `Stop`) keep Stillwater Studio and the floating companion synchronized with Antigravity:

- **Zero model tokens consumed.** The sidecar sets `allows_user_interactions: false` and hooks only write local activity metadata (`scripts/hook-bridge.mjs`). Nothing is injected into system instructions, user prompts, or tool results.
- **Low-overhead local engine.** `scripts/context-reader.mjs` tails only newly appended transcript bytes (`O(new bytes)`) with cached path resolution (`~0.2 ms` JS overhead on cache hits), `sidecars/sanctuary/main.mjs` caches JSON and static assets by `(mtimeMs, size)` and supports a `?since=<rev>` unchanged fast-path (`~160 bytes`), and both UI clients use adaptive polling (`800 ms` active, `2400 ms` idle, paused when hidden) with Eco Frame Pacing (`30 fps` calm idle, `60 fps` active, `0 fps` when hidden or in Liquid Pulse mode).
- **Hardened loopback-only bridge.** The internal HTTP server serving the native macOS overlay binds exclusively to `127.0.0.1` on an ephemeral port and enforces strict `Host` matching, same-origin checks, a 192-bit per-session cryptographic token, a 64 KiB request cap, and a static file allowlist.
- **Private local state.** Preferences, prompt drafts, and pinned snippets stay outside the plugin folder under `~/.stillwater-sanctuary/`.

### Platform support and building the macOS binary

- **macOS (Apple Silicon and Intel, macOS 13+):** Full support out of the box, including the prebuilt Universal Mach-O binary (`arm64` + `x86_64`) at [`desktop/stillwater-overlay`](desktop/stillwater-overlay) and full Swift source at [`desktop/StillwaterOverlay.swift`](desktop/StillwaterOverlay.swift). Rebuild locally anytime with `./desktop/build.sh`.
- **Linux and Windows:** Full support for both Light and Dark themes, animated Chat overlays, Stillwater Studio Side Pane, zero-token hooks, context sparkline, session file/command footprint, Web Audio soundscape, and Focus Timer (requires Node.js 18+; the native Swift floating overlay is macOS-only).

## Optical water and motion detail

<img src="docs/preview-detail-motion.webp" alt="Animated side-by-side detail of Morning Low Tide and Moonlit Basalt showing flowing hair, swaying feet, concentric ripples, swimming koi wakes, and refracted torii reflections" width="100%" />

Each animated wallpaper is rendered as a mathematically periodic loop and packed below Antigravity's 4 MiB WebP limit:

1. **5K supersampled base artwork.** Both base renders are upscaled 4x to 5376 by 3024 pixels with dual-model Real-ESRGAN (`realesrgan-x4plus-anime` on linework and character hair, `realesrgan-x4plus` on wet stone and river pebbles), color-graded to hold clarity through Antigravity's Home fade mask, and output at full 1080p for both Home (`14.3` to `16.1 fps`) and reframed Chat (`18.2 fps`).
2. **Real optical refraction and synced reflections in WebGL2 GLSL.** A periodic multi-source heightfield combines ambient pool swells, synchronized ripples emitted from the seated figure's toes, buoyant lotus pad bobbing, and trailing Kelvin V-wakes behind each swimming koi. Analytical wave normals refract the underlying pool pixels while the reflection beneath her feet sways in sync with her toe motion.
3. **Glide-and-kick koi and Voronoi caustics.** Four painterly koi sprites (Kohaku, Platinum Ogon, Yamabuki Gold, and Taisho Sanke) swim with a periodic kick-and-glide rhythm along open upper-water paths that frame the greeting pill on Home and glide visibly along the side margins in Chat, casting depth-offset pebble shadows under dual-layer chromatic Voronoi caustics.
4. **Natural eye blink, layered hair breeze, and ambient light.** A hand-matched closed-eyelid layer sweeps one top-down blink per loop while keeping dry stone, kimono sleeves, and obi locked pixel-exact. Free-flowing hair locks drift over a pale-stone clean-plate, Light mode adds drifting cherry petals and dappled morning sunlight (`komorebi`), and Dark mode pairs moonlit water reflections with a multi-harmonic stone-lantern candle flicker using uniform-quality `-sharp_yuv` WebP frames to prevent 16 by 16 lossy delta blocks.

## Color palette and contrast

<img src="docs/palette-card.svg" alt="Stillwater Torii Light and Dark UI and Prism syntax color swatches" width="100%" />

Every UI seed and all 18 Prism syntax tokens in both Light and Dark themes pass WCAG 2.1 AA contrast over the solid background, the translucent card, and the worst-case frosted chat column overlay.

| Pairing | Morning Low Tide (Light) | Moonlit Basalt (Dark) | WCAG threshold |
| :--- | :---: | :---: | :---: |
| Body text on `background` | `13.67:1` | `15.23:1` | `>= 4.5:1` |
| Body text on `card` | `14.44:1` | `13.94:1` | `>= 4.5:1` |
| `primaryForeground` on `primary` | `6.00:1` | `8.13:1` | `>= 4.5:1` |
| Inline `codeForeground` on `background` | `6.97:1` | `9.91:1` | `>= 3.0:1` |
| Lowest of 18 Prism syntax tokens (`comment`) | `5.56:1` | `6.18:1` | `>= 3.0:1` |

## Asset specifications

| Asset | Surface | Resolution | Frames | Frame rate | Size |
| :--- | :--- | :---: | :---: | :---: | :---: |
| [`assets/home-light.webp`](assets/home-light.webp) | Home (Light) | `1920 x 1080` | 68 | `16.1 fps` | `3.81 MiB` |
| [`assets/home-dark.webp`](assets/home-dark.webp) | Home (Dark) | `1920 x 1080` | 52 | `14.3 fps` | `3.78 MiB` |
| [`assets/chat-light.webp`](assets/chat-light.webp) | Chat (Light, reframed) | `1920 x 1080` | 64 | `18.2 fps` | `1.80 MiB` |
| [`assets/chat-dark.webp`](assets/chat-dark.webp) | Chat (Dark, reframed) | `1920 x 1080` | 64 | `18.2 fps` | `3.68 MiB` |
| [`assets/chat-column-light.svg`](assets/chat-column-light.svg) | Chat column (Light) | Vector | CSS animated | Native | `9.2 KiB` |
| [`assets/chat-column-dark.svg`](assets/chat-column-dark.svg) | Chat column (Dark) | Vector | CSS animated | Native | `9.1 KiB` |
| [`assets/pond/`](assets/pond) | Stillwater Studio scenes & sprites | 2x Retina | 15 WebPs + meta | Live Canvas | `328 KiB` |
| [`desktop/stillwater-overlay`](desktop/stillwater-overlay) | macOS Floating Companion | Universal Mach-O | `arm64` + `x86_64` | Native 60 fps | `211 KiB` |

<details>
<summary><strong>Bundle layout</strong></summary>

```text
stillwater-torii/
├── plugin.json
├── hooks.json
├── LICENSE
├── README.md
├── themes/
│   ├── stillwater-torii-light.json
│   └── stillwater-torii-dark.json
├── assets/
│   ├── logo.svg
│   ├── home-light.webp
│   ├── home-dark.webp
│   ├── chat-light.webp
│   ├── chat-dark.webp
│   ├── chat-column-light.svg
│   ├── chat-column-dark.svg
│   └── pond/
│       ├── sprite-meta.json
│       ├── scene-{light,dark,dark-unlit}.webp
│       ├── koi-{kohaku,sanke,gold,platinum}.webp
│       └── maiden-{light,dark}-{blink,hair,foot-near,foot-far}.webp
├── scripts/
│   ├── run-hook.sh
│   ├── hook-bridge.mjs
│   └── context-reader.mjs
├── sidecars/
│   └── sanctuary/
│       ├── sidecar.json
│       ├── main.mjs
│       ├── index.html
│       ├── styles.css
│       ├── app.js
│       ├── pond-engine.js
│       ├── audio-engine.js
│       ├── desktop.html
│       ├── desktop.css
│       └── desktop.js
├── desktop/
│   ├── StillwaterOverlay.swift
│   ├── build.sh
│   └── stillwater-overlay
└── docs/
    ├── preview-toggle-demo.webp
    ├── preview-detail-motion.webp
    ├── preview-home-light.webp
    ├── preview-home-dark.webp
    ├── preview-chat-light.webp
    ├── preview-chat-dark.webp
    ├── sidepane-light-dark.webp
    ├── overlay-morph-states.webp
    └── palette-card.svg
```

</details>

## License

MIT. See [LICENSE](LICENSE).
