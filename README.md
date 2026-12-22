<div align="center">

<img src="assets/logo.svg" alt="Stillwater Torii emblem" width="84" height="84" />

# Stillwater Torii

**Paired Light and Dark seaside shrine themes for Google Antigravity.**

[![Release](https://img.shields.io/github/v/release/Sahapap-Usadee/stillwater-torii?color=a44030)](https://github.com/Sahapap-Usadee/stillwater-torii/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-175969.svg)](LICENSE)
[![Presets: 3 Paired Modes](https://img.shields.io/badge/presets-3%20Paired%20Modes-1d5b6f.svg)](#included-presets)
[![Contrast: WCAG AA](https://img.shields.io/badge/contrast-WCAG%20AA-1c6354.svg)](#color-palette-and-contrast)

[Install](#install) · [Presets](#included-presets) · [Theme previews](#theme-previews) · [Rainy Shrine](#rainy-shrine-preset) · [Companion plugin](#companion-plugin-stillwater-sanctuary) · [Live toggle MP4](https://github.com/Sahapap-Usadee/stillwater-torii/releases/download/v2.3.1/stillwater-torii-live-toggle.mp4)

<br />

<img src="docs/preview-toggle-demo.webp" alt="Live screen recording of Stillwater Torii switching between Morning Low Tide (Light) and Moonlit Basalt (Dark) inside Google Antigravity" width="100%" />

*Live recording in Google Antigravity switching between Morning Low Tide (Light) and Moonlit Basalt (Dark). Download the [live toggle MP4 (4.8 MiB)](https://github.com/Sahapap-Usadee/stillwater-torii/releases/download/v2.3.1/stillwater-torii-live-toggle.mp4) or the [full demo reel MP4 (6.8 MiB)](https://github.com/Sahapap-Usadee/stillwater-torii/releases/download/v2.3.1/stillwater-torii-demo.mp4) from release v2.3.1.*

</div>

## Overview

Stillwater Torii is a paired Light and Dark UI theme plugin for Google Antigravity. Each preset registers under a shared Light and Dark label, so toggling appearance mode keeps the same seaside shrine reflecting pool scene across both modes.

All visual subjects stay within the upper 55 percent of the frame, and koi lanes frame the centered greeting pill without passing behind the text. The lower 40 percent transitions smoothly into the UI background color so the bottom prompt composer sits cleanly without cutting off any subject.

## Included presets

Switch between all three Light + Dark pairs anytime under **Settings**, then **Appearance**, then **Preset**:

| Preset | Modes | Description |
| :--- | :---: | :--- |
| **Stillwater Torii** | Light + Dark | Full animated 1080p Home (`14.3` to `16.1 fps`) and reframed 1080p Chat (`18.2 fps`) with stretch-safe animated `chatColumn` overlays (Seigaiha corner brackets, swaying glass Furin wind chime, Hanko seal, composer aura, and rising petals or fireflies). |
| **Stillwater Torii (Rainy Shrine)** | Light + Dark | Misty rainfall variation (Morning Drizzle and Moonlit Rain) rendered in WebGL2 with 14 periodic concentric raindrop ripples across the pool, fine diagonal rain streaks, and raindrop `chatColumn` overlays. |
| **Stillwater Torii (4K Still)** | Light + Dark | Native 4K (`3840 x 2160`) zero-motion Retina stills (`288` to `593 KiB`) paired with static clean `chatColumn` overlays for battery-saving deep work. |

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
2. Scroll to **Themes** and click **Apply** on your preferred Stillwater Torii preset card (Light or Dark).
3. Open **New Conversation** to view the Home scene, or open an existing chat to view the reframed Chat background and frosted reading column.
4. Switch between presets, Light and Dark, or revert to `Default` anytime under **Settings**, then **Appearance**, then **Preset**.

To update an existing `git clone` installation, run `git -C ~/.gemini/config/plugins/stillwater-torii pull`.

## Theme previews

### Home view

The Home view displays the animated 1080p shallow water scene in the upper half with koi paths routed cleanly around the center greeting pill, fading into `#f4f1e8` in Light mode and `#0d1520` in Dark mode behind the composer.

| Morning Low Tide (Light) | Moonlit Basalt (Dark) |
| :---: | :---: |
| <img src="docs/preview-home-light.webp" alt="Stillwater Torii Morning Low Tide Home view screenshot" width="100%" /> | <img src="docs/preview-home-dark.webp" alt="Stillwater Torii Moonlit Basalt Home view screenshot" width="100%" /> |

### Chat view and Prism syntax colors

The Chat view uses dedicated reframed 1080p `18.2 fps` backgrounds so the left margin shows weathered shrine stone steps (never slicing across the seated figure) and the right margin frames the stone lantern, lotus pads, and dedicated side-margin koi lanes. A stretch-safe animated SVG reading column (`chatColumn`) keeps assistant prose, inline code, and fenced code blocks at WCAG AA contrast while framing the column with Seigaiha corner brackets, a swaying glass Furin wind chime, a quiet bottom-right Hanko seal, and rising petals or fireflies (honoring `prefers-reduced-motion`).

| Morning Low Tide (Light) | Moonlit Basalt (Dark) |
| :---: | :---: |
| <img src="docs/preview-chat-light.webp" alt="Stillwater Torii Morning Low Tide Chat view screenshot" width="100%" /> | <img src="docs/preview-chat-dark.webp" alt="Stillwater Torii Moonlit Basalt Chat view screenshot" width="100%" /> |

### Rainy Shrine preset

<img src="docs/preview-rainy-shrine.webp" alt="Animated side-by-side preview of Stillwater Torii Rainy Shrine preset in Morning Drizzle Light and Moonlit Rain Dark" width="100%" />

Both Rainy Shrine modes render 14 strictly periodic concentric raindrop rings directly inside the WebGL2 water heightfield so every droplet refracts real submerged pebbles, koi, and torii reflections under fine slanted rain streaks and misty grading.

## Companion plugin: Stillwater Sanctuary

Pair Stillwater Torii with [**Stillwater Sanctuary**](https://github.com/Sahapap-Usadee/stillwater-sanctuary), the official interactive companion plugin featuring a live interactive Side Pane pond, zero-token Antigravity lifecycle hooks, a Shallow-Water Context Vessel, an offline Web Audio Zen mixer, an Incense Focus Timer, and a native macOS Swift **Dynamic Sanctuary Overlay** (morphing Liquid-Glass Pill, Command Drawer with Quick Prompt Buffer, and Compact Jewels).

<a href="https://github.com/Sahapap-Usadee/stillwater-sanctuary">
  <img src="docs/hero-sanctuary.webp" alt="Stillwater Sanctuary interactive Side Pane and macOS native Dynamic Sanctuary Floating Overlay" width="100%" />
</a>

```bash
agy plugin install https://github.com/Sahapap-Usadee/stillwater-sanctuary
```

## Optical water and motion detail

<img src="docs/preview-detail-motion.webp" alt="Animated side-by-side detail of Morning Low Tide and Moonlit Basalt showing flowing hair, swaying feet, concentric ripples, swimming koi wakes, and refracted torii reflections" width="100%" />

Each animated wallpaper is rendered as a mathematically periodic seamless loop and packed below Antigravity's 4 MiB WebP limit:

1. **5K supersampled base artwork.** Both base renders are upscaled 4x to 5376 by 3024 pixels with dual-model Real-ESRGAN (`realesrgan-x4plus-anime` on linework and character hair, `realesrgan-x4plus` on wet stone and river pebbles), color-graded to hold clarity through Antigravity's Home fade mask, and output at full 1080p for both Light and Dark Home (`14.3` to `16.1 fps`), 1080p `18.2 fps` for reframed Chat, and native 4K (`3840 x 2160`) for the 4K Still preset.
2. **Real optical refraction and synced reflections in WebGL2 GLSL.** A periodic multi-source heightfield combines ambient pool swells, synchronized ripples emitted from the seated figure's toes, buoyant lotus pad bobbing, trailing Kelvin V-wakes behind each swimming koi, and (in Rainy Shrine) 14 periodic concentric raindrop rings. Analytical wave normals refract the underlying pool pixels while the reflection beneath her feet sways in sync with her toe motion.
3. **Glide-and-kick koi and Voronoi caustics.** Four painterly koi sprites (Kohaku, Platinum Ogon, Yamabuki Gold, and Taisho Sanke) swim with a periodic kick-and-glide rhythm and curve into turns along open upper-water paths that frame the greeting pill on Home and swim visibly along the side margins in Chat, casting depth-offset pebble shadows under dual-layer chromatic Voronoi caustics.
4. **Natural eye blink, layered hair breeze, and ambient light.** A hand-matched closed-eyelid layer sweeps one top-down eyelid blink per loop while keeping dry stone, kimono sleeves, and obi locked pixel-exact. Free-flowing hair locks are isolated strictly left of the sleeve over a pale-stone clean-plate, Light mode adds drifting cherry petals and dappled morning sunlight (`komorebi`), Dark mode pairs moonlit water reflections with a multi-harmonic stone-lantern candle flicker, and Rainy Shrine adds slanted rainfall streaks with misty grading. Dark loops use uniform-quality pure opaque upper-band `-sharp_yuv` WebP frames to prevent 16 by 16 lossy delta blocks and loop-wrap quality flicker.

## Color palette and contrast

<img src="docs/palette-card.svg" alt="Stillwater Torii Light and Dark UI and Prism syntax color swatches" width="100%" />

Every UI seed and all 18 Prism syntax tokens across all six theme JSONs pass WCAG 2.1 AA contrast over the solid background, the translucent card, and the worst-case frosted chat column overlay.

| Pairing | Morning Low Tide (Light) | Moonlit Basalt (Dark) | Rainy Shrine (Light / Dark) | WCAG threshold |
| :--- | :---: | :---: | :---: | :---: |
| Body text on `background` | `13.67:1` | `15.23:1` | `13.90:1` / `15.35:1` | `>= 4.5:1` |
| Body text on `card` | `14.44:1` | `13.94:1` | `14.81:1` / `14.06:1` | `>= 4.5:1` |
| `primaryForeground` on `primary` | `6.00:1` | `8.13:1` | `7.41:1` / `9.89:1` | `>= 4.5:1` |
| Inline `codeForeground` on `background` | `6.97:1` | `9.91:1` | `7.49:1` / `10.65:1` | `>= 3.0:1` |
| Lowest of 18 Prism syntax tokens (`comment`) | `5.56:1` | `6.18:1` | `5.71:1` / `6.31:1` | `>= 3.0:1` |

## Asset specifications

| Asset | View | Resolution | Frames | Frame rate | Size |
| :--- | :--- | :---: | :---: | :---: | :---: |
| [`assets/home-light.webp`](assets/home-light.webp) | Home (Light) | `1920 x 1080` | 68 | `16.1 fps` | `3.81 MiB` |
| [`assets/home-dark.webp`](assets/home-dark.webp) | Home (Dark) | `1920 x 1080` | 52 | `14.3 fps` | `3.78 MiB` |
| [`assets/chat-light.webp`](assets/chat-light.webp) | Chat (Light, reframed) | `1920 x 1080` | 64 | `18.2 fps` | `1.80 MiB` |
| [`assets/chat-dark.webp`](assets/chat-dark.webp) | Chat (Dark, reframed) | `1920 x 1080` | 64 | `18.2 fps` | `3.68 MiB` |
| [`assets/home-rain-light.webp`](assets/home-rain-light.webp) | Rainy Shrine Home (Light) | `1920 x 1080` | 56 | `15.2 fps` | `3.63 MiB` |
| [`assets/home-rain-dark.webp`](assets/home-rain-dark.webp) | Rainy Shrine Home (Dark) | `1600 x 900` | 56 | `15.2 fps` | `3.67 MiB` |
| [`assets/home-still-light.webp`](assets/home-still-light.webp) | 4K Still Home (Light) | `3840 x 2160` | 1 | Static | `593 KiB` |
| [`assets/home-still-dark.webp`](assets/home-still-dark.webp) | 4K Still Home (Dark) | `3840 x 2160` | 1 | Static | `488 KiB` |
| [`assets/chat-still-light.webp`](assets/chat-still-light.webp) | 4K Still Chat (Light) | `3840 x 2160` | 1 | Static | `341 KiB` |
| [`assets/chat-still-dark.webp`](assets/chat-still-dark.webp) | 4K Still Chat (Dark) | `3840 x 2160` | 1 | Static | `288 KiB` |
| [`assets/chat-column-light.svg`](assets/chat-column-light.svg) | Chat column (Light) | Vector | CSS animated | Native | `9.2 KiB` |
| [`assets/chat-column-dark.svg`](assets/chat-column-dark.svg) | Chat column (Dark) | Vector | CSS animated | Native | `9.1 KiB` |
| [`assets/chat-column-rain-light.svg`](assets/chat-column-rain-light.svg) | Rainy Chat column (Light) | Vector | CSS animated | Native | `5.1 KiB` |
| [`assets/chat-column-rain-dark.svg`](assets/chat-column-rain-dark.svg) | Rainy Chat column (Dark) | Vector | CSS animated | Native | `5.1 KiB` |
| [`assets/chat-column-still-light.svg`](assets/chat-column-still-light.svg) | 4K Still Chat column (Light) | Vector | Static | Native | `3.5 KiB` |
| [`assets/chat-column-still-dark.svg`](assets/chat-column-still-dark.svg) | 4K Still Chat column (Dark) | Vector | Static | Native | `3.4 KiB` |

<details>
<summary><strong>Bundle layout</strong></summary>

```text
stillwater-torii/
├── plugin.json
├── LICENSE
├── README.md
├── themes/
│   ├── stillwater-torii-light.json
│   ├── stillwater-torii-dark.json
│   ├── stillwater-torii-rain-light.json
│   ├── stillwater-torii-rain-dark.json
│   ├── stillwater-torii-still-light.json
│   └── stillwater-torii-still-dark.json
├── assets/
│   ├── logo.svg
│   ├── home-light.webp
│   ├── home-dark.webp
│   ├── chat-light.webp
│   ├── chat-dark.webp
│   ├── home-rain-light.webp
│   ├── home-rain-dark.webp
│   ├── home-still-light.webp
│   ├── home-still-dark.webp
│   ├── chat-still-light.webp
│   ├── chat-still-dark.webp
│   ├── chat-column-light.svg
│   ├── chat-column-dark.svg
│   ├── chat-column-rain-light.svg
│   ├── chat-column-rain-dark.svg
│   ├── chat-column-still-light.svg
│   └── chat-column-still-dark.svg
└── docs/
    ├── preview-toggle-demo.webp
    ├── preview-rainy-shrine.webp
    ├── preview-detail-motion.webp
    ├── preview-home-light.webp
    ├── preview-home-dark.webp
    ├── preview-chat-light.webp
    ├── preview-chat-dark.webp
    ├── hero-sanctuary.webp
    └── palette-card.svg
```

</details>

## License

MIT. See [LICENSE](LICENSE).
