<div align="center">

<img src="assets/logo.svg" alt="Stillwater Torii emblem" width="84" height="84" />

# Stillwater Torii

**Paired Light and Dark seaside shrine themes for Google Antigravity.**

[![Release](https://img.shields.io/github/v/release/Sahapap-Usadee/stillwater-torii?color=a44030)](https://github.com/Sahapap-Usadee/stillwater-torii/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-175969.svg)](LICENSE)
[![Modes: Light + Dark](https://img.shields.io/badge/modes-Light%20%2B%20Dark-1d5b6f.svg)](#theme-previews)
[![Contrast: WCAG AA](https://img.shields.io/badge/contrast-WCAG%20AA-1c6354.svg)](#color-palette-and-contrast)

[Install](#install) · [Theme previews](#theme-previews) · [Motion detail](#optical-water-and-motion-detail) · [Color palette](#color-palette-and-contrast) · [Live toggle MP4](https://github.com/Sahapap-Usadee/stillwater-torii/releases/download/v2.2.0/stillwater-torii-live-toggle.mp4)

<br />

<img src="docs/preview-toggle-demo.webp" alt="Live screen recording of Stillwater Torii switching between Morning Low Tide (Light) and Moonlit Basalt (Dark) inside Google Antigravity" width="100%" />

*Live recording in Google Antigravity switching between Morning Low Tide (Light) and Moonlit Basalt (Dark). Download the [live toggle MP4 (4.8 MiB)](https://github.com/Sahapap-Usadee/stillwater-torii/releases/download/v2.2.0/stillwater-torii-live-toggle.mp4) or the [full demo reel MP4 (6.8 MiB)](https://github.com/Sahapap-Usadee/stillwater-torii/releases/download/v2.2.0/stillwater-torii-demo.mp4) from release v2.2.0.*

</div>

## Overview

Stillwater Torii is a paired Light and Dark UI theme plugin for Google Antigravity. Both modes register under the shared `Stillwater Torii` preset label, so toggling Light and Dark in Antigravity keeps the same seaside shrine reflecting pool scene across both modes.

All visual subjects stay within the upper 55 percent of the frame. The lower 40 percent transitions smoothly into the UI background color, so the centered greeting pill and bottom prompt composer never cut across the seated figure, the torii reflection, or the swimming koi.

## Install

### Antigravity CLI

Run this command to install the plugin directly from GitHub:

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

### Activate the theme

1. Open Antigravity and go to **Plugins**, then **Installed**, then **Stillwater Torii**.
2. Scroll to **Themes** and click **Apply** on either the Light or Dark Stillwater Torii card.
3. Open **New Conversation** to view the Home animation, or open an existing chat to view the frosted reading column.
4. Switch between Light and Dark or revert to `Default` anytime under **Settings**, then **Appearance**, then **Preset**.

To update an existing `git clone` installation, run `git -C ~/.gemini/config/plugins/stillwater-torii pull`.

## Theme previews

### Home view

The Home view displays the animated shallow water scene in the upper half and fades cleanly into `#f4f1e8` in Light mode and `#0d1520` in Dark mode behind the composer.

| Morning Low Tide (Light) | Moonlit Basalt (Dark) |
| :---: | :---: |
| <img src="docs/preview-home-light.webp" alt="Stillwater Torii Morning Low Tide Home view screenshot" width="100%" /> | <img src="docs/preview-home-dark.webp" alt="Stillwater Torii Moonlit Basalt Home view screenshot" width="100%" /> |

### Chat view and Prism syntax colors

The Chat view layers a stretch-safe animated frosted SVG backdrop (`chatColumn`) over the calm animated pool so assistant prose, inline code, status badges, and fenced code blocks keep high contrast while an animated shrine seal, soft bottom composer aura, and rising petals or fireflies animate cleanly along the reading column bounds (honoring `prefers-reduced-motion`).

| Morning Low Tide (Light) | Moonlit Basalt (Dark) |
| :---: | :---: |
| <img src="docs/preview-chat-light.webp" alt="Stillwater Torii Morning Low Tide Chat view screenshot" width="100%" /> | <img src="docs/preview-chat-dark.webp" alt="Stillwater Torii Moonlit Basalt Chat view screenshot" width="100%" /> |

## Optical water and motion detail

<img src="docs/preview-detail-motion.webp" alt="Animated side-by-side detail of Morning Low Tide and Moonlit Basalt showing flowing hair, swaying feet, concentric ripples, swimming koi wakes, and refracted torii reflections" width="100%" />

Each animated wallpaper is rendered as a mathematically periodic seamless loop and packed below Antigravity's 4 MiB WebP limit:

1. **5K supersampled base artwork.** Both base renders are upscaled 4x to 5376 by 3024 pixels with dual-model Real-ESRGAN (`realesrgan-x4plus-anime` on linework and character hair, `realesrgan-x4plus` on wet stone and river pebbles), color-graded to hold clarity through Antigravity's Home fade mask, and rendered at 15.2 to 16.1 fps for Home and 14.3 fps for Chat.
2. **Real optical refraction and synced reflections in WebGL2 GLSL.** A periodic multi-source heightfield combines ambient pool swells, synchronized ripples emitted from the seated figure's toes, buoyant lotus pad bobbing, and trailing Kelvin V-wakes behind each swimming koi. Analytical wave normals refract the underlying pool pixels, while the reflection beneath her feet sways in sync with her toe motion.
3. **Glide-and-kick koi and Voronoi caustics.** Four painterly koi sprites (Kohaku, Platinum Ogon, Yamabuki Gold, and Taisho Sanke) swim with a periodic kick-and-glide rhythm and curve into turns along curved upper-water paths, casting depth-offset pebble shadows under dual-layer chromatic Voronoi caustics projected across both the riverbed and the backs of the fish.
4. **Natural eye blink, layered hair breeze, and ambient light.** A hand-matched closed-eyelid layer sweeps one top-down eyelid blink per loop while keeping dry stone, kimono sleeves, and obi locked pixel-exact. Free-flowing hair locks are isolated strictly left of the sleeve over a pale-stone clean-plate, Light mode adds subtle drifting cherry petals and dappled morning sunlight (`komorebi`), and Dark mode pairs softened moonlit water reflections with a multi-harmonic stone-lantern candle flicker. Dark and Chat loops use uniform-quality pure opaque upper-band `-sharp_yuv` WebP frames to prevent 16 by 16 lossy delta blocks and loop-wrap quality flicker in dark water gradients.

## Color palette and contrast

<img src="docs/palette-card.svg" alt="Stillwater Torii Light and Dark UI and Prism syntax color swatches" width="100%" />

Every UI seed and all 18 Prism syntax tokens pass WCAG 2.1 AA contrast over the solid background, the translucent card, and the worst-case frosted chat column overlay.

| Pairing | Morning Low Tide (Light) | Moonlit Basalt (Dark) | WCAG threshold |
| :--- | :---: | :---: | :---: |
| Body text on `background` | `13.67:1` | `15.23:1` | `>= 4.5:1` |
| Body text on `card` | `14.47:1` | `13.91:1` | `>= 4.5:1` |
| Body text on worst-case `chatColumn` | `11.99:1` | `12.40:1` | `>= 4.5:1` |
| `primaryForeground` on `primary` | `6.00:1` | `8.13:1` | `>= 4.5:1` |
| Inline `codeForeground` on `background` | `6.97:1` | `9.91:1` | `>= 3.0:1` |
| Lowest of 18 Prism syntax tokens (`comment`) | `5.56:1` (`4.88:1` chat) | `6.18:1` (`5.03:1` chat) | `>= 3.0:1` |

## Asset specifications

| Asset | View | Resolution | Frames | Frame rate | Size |
| :--- | :--- | :---: | :---: | :---: | :---: |
| [`assets/home-light.webp`](assets/home-light.webp) | Home (Light) | `1920 x 1080` | 68 | `16.1 fps` | `3.80 MiB` |
| [`assets/home-dark.webp`](assets/home-dark.webp) | Home (Dark) | `1600 x 900` | 60 | `15.2 fps` | `3.64 MiB` |
| [`assets/chat-light.webp`](assets/chat-light.webp) | Chat (Light) | `1600 x 900` | 60 | `14.3 fps` | `3.60 MiB` |
| [`assets/chat-dark.webp`](assets/chat-dark.webp) | Chat (Dark) | `1600 x 900` | 60 | `14.3 fps` | `3.65 MiB` |
| [`assets/chat-column-light.svg`](assets/chat-column-light.svg) | Chat column (Light) | Vector | CSS animated | Native | `6.9 KiB` |
| [`assets/chat-column-dark.svg`](assets/chat-column-dark.svg) | Chat column (Dark) | Vector | CSS animated | Native | `6.9 KiB` |

<details>
<summary><strong>Bundle layout</strong></summary>

```text
stillwater-torii/
├── plugin.json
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
│   └── chat-column-dark.svg
└── docs/
    ├── preview-toggle-demo.webp
    ├── preview-detail-motion.webp
    ├── preview-home-light.webp
    ├── preview-home-dark.webp
    ├── preview-chat-light.webp
    ├── preview-chat-dark.webp
    └── palette-card.svg
```

</details>

## License

MIT. See [LICENSE](LICENSE).
