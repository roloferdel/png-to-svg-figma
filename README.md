# PNG to SVG — Figma plugin

Turn raster images into editable vectors without leaving Figma. Runs
entirely on your machine: no uploads, no accounts, no AI credits, no
usage limits.

**[Install from Figma Community →](https://www.figma.com/community/plugin/1671229473234822623)**

Built by [Pixeloper](https://pixeloper.com/png-to-svg).

---

## What it does

- Reads a layer straight off the Figma canvas — images, frames, groups,
  even vectors. No hunting for the file on disk.
- Traces it into real cubic Bézier curves with corner detection.
- Places the result on top of the original, at the same size and position,
  inside the same container.
- Or downloads the `.svg` to use on a website or app.

It works on flat-color artwork: logos, icons, illustrations. It is not a
photo tracer and does not pretend to be one — photographs, gradients and
soft shadows come out posterized into flat bands.

## How it works

The plugin is split across Figma's two execution contexts:

| File | Context | Role |
|---|---|---|
| `code.js` | Sandbox (no DOM) | Reads the selection through the Figma API, extracts image bytes or exports the node, places the resulting SVG. |
| `ui.html` | iframe (real DOM) | Decodes the PNG on a canvas, detects the palette, runs the tracer, and handles downloads. |

Everything the tracer needs lives in the iframe, because the sandbox has
no DOM and therefore cannot decode images or create download links.
`manifest.json` declares `networkAccess: none`, so the plugin has no
network access at all.

### Palette detection

Rather than asking a quantizer to invent N colors, the plugin extracts the
image's **actual** dominant colors and hands that palette to the tracer
explicitly. Antialiasing tones are individually rare, so they fall below
the area threshold and get excluded instead of becoming sliver paths.

### Adaptive resampling

Images larger than 1800px are downscaled, and the resampling filter is
chosen by content, because the two kinds of artwork want opposites:

- **Flat / hard-edged art** → nearest neighbour, which preserves the exact
  palette. Smooth resampling on a 6-color PNG produced 1901 colors, and
  those invented in-between tones are what make straight lines wobble.
- **Antialiased art** → smooth resampling, which produced far lighter
  files (4.5 KB vs 26.6 KB) because nearest turns soft edges into
  staircases that need hundreds of extra curves.

### Layered tracing

Each color is traced as its own Potrace layer, largest area first. Every
layer's mask is cumulative — it includes itself plus every layer stacked
above it — so adjacent regions overlap rather than leaving hairline seams.

## Running it locally

1. Clone or download this repository.
2. Open `manifest.json` and replace `YOUR_PLUGIN_ID_HERE`. In Figma, go to
   **Plugins → Development → New plugin…** to generate an ID, or leave any
   placeholder string if you only intend to run it locally.
3. In Figma desktop: **Plugins → Development → Import plugin from
   manifest…** and pick `manifest.json`.

There is no build step. `ui.html` is self-contained, with the tracing
engine inlined so the plugin works fully offline.

## License

**GPL-2.0-or-later.** See [`LICENSE`](LICENSE).

The tracing engine derives from [Potrace](https://potrace.sourceforge.net/)
by Peter Selinger, which is GPL-licensed. Because this plugin incorporates
that code, the plugin as a whole carries the same license. See
[`NOTICE.md`](NOTICE.md) for full third-party attributions.
