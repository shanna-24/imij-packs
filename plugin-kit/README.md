# The Imij plugin kit

A filter pack adds filters to Imij's **Filter** and **Adjust** menus. Each filter is a small JavaScript module that
changes pixels. Imij runs it in a sandbox, does everything else (the selection, masks, undo, filter layers, macros,
AI Assist and MCP) and makes its settings dialog from the manifest.

This kit has:

- `examples/`: four packs of one filter each, to copy from (Soft Contrast is a 16-bit, API 2 one).
- `tools/validate.mjs`: checks a pack as Imij does and runs each filter once.
- `tools/pack.mjs`: zips a pack as an `.imijpack` file.
- `imij-plugin.d.ts`: types for your editor.

Filter packs need Imij 1.1 or later, in the Mac app.

The kit's home is https://github.com/shanna-24/imij-packs/tree/main/plugin-kit. Its tools need only Node 18 or later;
run them from the folder that holds `plugin-kit/`. The kit is MIT-licensed (see `LICENSE`); your packs can use any
licence you like.

## A pack

A pack is a folder:

```
my-pack/
  manifest.json      what the pack is and what its filters are
  myFilter.js        one script for each filter
  README.md          optional
  LICENSE            optional (or LICENSE.md, LICENSE.txt)
```

Nothing else may be in it: no other files, no folders. Limits: 20 MB for the whole pack, 2 MB a script, 50 filters,
20 settings a filter.

### manifest.json

```json
{
  "imijPack": 1,
  "id": "gradient-map",
  "name": "Gradient Map",
  "version": "1.0.0",
  "author": "Your Name",
  "homepage": "https://example.com/gradient-map",
  "minImij": "1.1.0",
  "api": 1,
  "filters": [
    {
      "id": "gradientMap",
      "name": "Gradient Map",
      "description": "Maps brightness to a gradient between two colours.",
      "script": "gradientMap.js",
      "kind": "point",
      "menu": "adjust",
      "settings": [
        { "key": "shadows", "label": "Shadows", "type": "colour", "default": "#1b1340" },
        { "key": "amount", "label": "Amount", "type": "number", "min": 0, "max": 100, "step": 1, "default": 100, "unit": "%" }
      ]
    }
  ]
}
```

- `id`: lowercase letters, digits and hyphens, 3 to 24 characters, starting with a letter.
- `version`: a semantic version such as `1.2.0`. `minImij` is the oldest Imij it runs on. `api` is 1 for 8-bit pixels, or 2 for 16-bit ones (Imij 2.1 or later, so set `minImij` to `2.1.0`).
- `homepage` (optional, `https://`): your pack's page. Imij links to it from the filters' dialogs, and from an image
  that uses your filters when someone opens it without the pack.
- A filter's `id` is camelCase, 1 to 24 characters. With the pack's ID it makes the filter's action ID,
  `plugin.gradient-map.gradientMap`, which macros, AI Assist and MCP use.
- `description`: one plain sentence, at most 200 characters, saying what the filter does in the person's words. It
  appears in the command palette and tells AI Assist what the filter is for.
- `kind`: `"point"` or `"area"` (below).
- `menu`: `"filter"` or `"adjust"`. A Filter menu filter needs a `group`: one of Imij's (Artistic, Blur, Colour,
  Distort, Light and Shadow, Noise, Photo, Render, Stylise) or a new one.
- `layer`: `false` for a filter too slow to run live (more than about a second on a large image). It can then be
  applied but not used as a filter layer. The default is `true`.
- Text is plain: no HTML, no `<` or `>`, no control characters, no fullwidth or styled letters, and no letters that pass for others (Latin mixed with Cyrillic or Greek, small capitals and other phonetic letters, dotless ı, or marks added to a Latin letter).

### Settings

Each setting becomes a control in the dialog, and a parameter for macros, AI Assist and MCP. Every setting needs a
`default`, and `key` is camelCase.

| `type` | Control | Fields |
|---|---|---|
| `number` | slider and box | `min`, `max`, `step`, `default`, optional `unit` and `decimals` |
| `integer` | slider and box | `min`, `max`, `step`, `default`, optional `unit` |
| `boolean` | tickbox | `default` |
| `choice` | pop-up menu | `choices` (2 to 20, each a `value` and `label`), `default` |
| `colour` | colour field | `default`, as `#RRGGBB` or `#RRGGBBAA` |

`label` is the dialog's text. An optional `description` tells AI Assist what the setting does.

## The script

Each script exports one filter as its default export. It needs no imports, and can import only other files in the
same pack. Pixels are RGBA, not premultiplied, laid out like `ImageData`.

- **API 1:** 8-bit values, 0 to 255, in a `Uint8ClampedArray`. In a 16-bit image Imij gives the filter an 8-bit copy,
  and the pixels it changes get 8-bit levels; its dialog says so.
- **API 2:** 16-bit values, 0 to 65,535, in a `Uint16Array`, in every image: a 16-bit image keeps every level, and an
  8-bit image's values come ×257 and go back rounded, so one code path serves both. A `Uint16Array` doesn't clamp,
  so round and keep each value within 0 to 65,535 before writing it. The Soft Contrast example is an API 2 filter.

### Point filters

A point filter changes each pixel on its own, in place:

```js
export default {
  apply(pixels, settings, ctx) {
    const d = pixels.data;
    for (let i = 0; i < d.length; i += 4) d[i] = 255 - d[i]; // invert red
  },
};
```

`pixels` is `{ width, height, data, x, y }`. `x` and `y` say where the block sits in the image: Imij hands a big image
over in bands.

### Area filters

An area filter reads pixels around each one it writes. `margin` says how far, so Imij hands over enough of the image
around each band:

```js
export default {
  margin(settings, image) { return Math.ceil(settings.radius); },
  apply(src, out, settings, ctx) {
    // read src, write out
  },
};
```

- `src` is the block plus up to `margin` pixels around it, clipped to the image. Don't change it.
- `out` is the block to write. `src.x`, `src.y`, `out.x` and `out.y` place both in the image.
- `margin` is a number, at most 1,024, or a function of the settings and the image size. Return `'image'` to read the
  whole image at once, as a filter that sorts whole rows must. Imij then doesn't split the work, and the filter works
  only on images that fit in memory whole.

A **generator** is a filter that ignores the pixels it is given and draws its own, such as the Checkerboard example.

### ctx

- `ctx.image`: `{ width, height }` of the whole image, for working out the centre and corners.
- `ctx.random(n)`: a random number generator for sequence `n` (a row number, say), giving numbers from 0 up to 1. Its
  seed is kept with the filter, so a filter layer and a macro give the same result every time and in every band. Don't
  use `Math.random`: results would change each time the layer is drawn.
- `ctx.colour(hex)`: `{ r, g, b, a }` from a colour setting: 0 to 255 for API 1, 0 to 65,535 for API 2.
- `ctx.log(...)`: writes to the plugin log in Settings › Plugins (with developer options on). At most 100 lines a run.
- `ctx.api`: the pack's API version, 1 or 2.

### What Imij does for you

The selection and its feathering, layer masks, Lock Transparency, undo, splitting the work into bands, running it off
the main thread, and blending a filter layer by its opacity, mask and blend mode. A filter sees only the pixels it is
given, and can't read files, reach the internet or see the rest of Imij.

### Time limits

Each band may take 10 seconds in a live preview or filter layer, and 60 seconds when applied. Past that the filter is
stopped and the person sees that it took too long. A filter that throws shows its message, with the script and line.

## Testing

1. Check the pack: `node plugin-kit/tools/validate.mjs path/to/my-pack`. It checks the files and manifest with Imij's
   own rules, then runs each filter on a test picture with its default settings, whole and in bands. The two must
   match: if they don't, the margin is too small or the filter uses `Math.random`.

   **`validate.mjs` runs the scripts in Node, outside Imij's sandbox, where they can do anything.** Use it only on
   packs you wrote or trust.

2. Load it in Imij: in **Settings › Plugins**, tick **Show developer options** and choose **Load Folder for
   Development…**. The pack is used straight from its folder, needs no approval, and reloads each time you save a file
   in it. Open filter layers redraw. The **Plugin log** shows `ctx.log` lines, errors with their line numbers, and how
   long each run took.

## Sharing a pack

`node plugin-kit/tools/pack.mjs path/to/my-pack` writes `<id>-<version>.imijpack` beside the folder. People install
it by double-clicking it. Imij shows it as from an unknown developer, with the author your manifest names, marked not
verified, and asks once before using it.

Share the `.imijpack` file yourself, for example from your own site or a GitHub release. The packs listed in
[PACKS.md](../PACKS.md) and on imij.app are Imij's own.

## Keeping a pack working

Images and macros remember your filter by its pack ID, filter ID and setting keys, so:

- Never change a pack's `id`, a filter's `id` or a setting's `key` once people have the pack. Add new ones instead.
- Within one major version (1.x), don't remove a filter or a setting. Imij warns people who install a version that
  does, and images that use it then show their saved result.
- A new setting needs a `default` that keeps the old look, so older images and macros look the same.
- Filter layers and macros made with version 1.x of your pack run on any installed 1.y. Raise the major version
  (2.0.0) only for changes that break these rules. An image made with 2.x then asks for 2.0 or later where only 1.x
  is installed.
- An image keeps a picture of each filter layer's last result, so it still looks right where the pack isn't installed.
