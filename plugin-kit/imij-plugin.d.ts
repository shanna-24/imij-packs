// Types for Imij filter packs (plugin API versions 1 and 2), for editors. Use them from a script with a JSDoc comment:
//
//   /** @type {import('./imij-plugin').PointFilter} */
//   export default { apply(pixels, settings, ctx) { … } };
//
// PackManifest describes manifest.json.

/**
 * A block of the image: RGBA, not premultiplied, in the image's colour space, laid out like ImageData. 8-bit
 * (Uint8ClampedArray, 0–255) for an API 1 pack; 16-bit (Uint16Array, 0–65,535) for an API 2 pack, in every image.
 * A Uint16Array doesn't clamp: round and keep values within 0 to 65,535 before writing them.
 */
export interface PluginPixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray | Uint16Array;
  /** Where this block's top-left pixel sits in the whole image. */
  readonly x: number;
  readonly y: number;
}

/** The same for every filter. */
export interface PluginCtx {
  /** The pack's API version (its manifest's `api`): 1, or 2 for 16-bit pixels. */
  readonly api: number;
  /** The whole image's size, to find its centre and corners. */
  readonly image: { readonly width: number; readonly height: number };
  /**
   * A seeded random number generator for sequence `n` (such as a row number), giving numbers from 0 up to 1. The
   * seed is stored with the filter, so a layer or macro gives the same result every time and in every band.
   */
  random(n: number): () => number;
  /** A colour setting's value as numbers from 0 to 255 (API 1), or 0 to 65,535 (API 2, which also reads #RRRRGGGGBBBB). */
  colour(hex: string): { r: number; g: number; b: number; a: number };
  /** Writes to the plugin log (Settings › Plugins, with developer options on). */
  log(...args: unknown[]): void;
}

/** Settings as one plain object, keyed by each setting's `key`. */
export type Settings = Record<string, number | boolean | string>;

/** Changes each pixel on its own: `pixels` is changed in place. */
export interface PointFilter {
  apply(pixels: PluginPixels, settings: Settings, ctx: PluginCtx): void;
}

/** How far around each pixel an area filter reads, at most 1,024; or 'image' to read the whole image (no bands). */
export type Margin = number | 'image';

/** Reads `src` (its block plus `margin` pixels around, clipped to the image) and writes `out`. */
export interface AreaFilter {
  margin?: Margin | ((settings: Settings, image: { width: number; height: number }) => Margin);
  apply(src: PluginPixels, out: PluginPixels, settings: Settings, ctx: PluginCtx): void;
}

interface SettingBase {
  /** camelCase, 1 to 24 characters; never change it once released. */
  key: string;
  /** The dialog's text, at most 40 characters. */
  label: string;
  /** For AI Assist and MCP, at most 200 characters. */
  description?: string;
}

export type Setting = SettingBase & (
  | { type: 'number'; min: number; max: number; step: number; default: number; unit?: string; decimals?: number }
  | { type: 'integer'; min: number; max: number; step: number; default: number; unit?: string }
  | { type: 'boolean'; default: boolean }
  | { type: 'choice'; choices: { value: string; label: string }[]; default: string }
  | { type: 'colour'; default: string }
);

export interface FilterManifest {
  /** camelCase, 1 to 24 characters; never change it once released. */
  id: string;
  name: string;
  /** One sentence, plain text, at most 200 characters: what the filter does, in the person's words. */
  description: string;
  script: string;
  kind: 'point' | 'area';
  menu: 'filter' | 'adjust';
  /** The Filter menu group: one of Imij's (Artistic, Blur, Colour, Distort, Light and Shadow, Noise, Photo, Render, Stylise) or a new one. Not for menu 'adjust'. */
  group?: string;
  /** false for a filter too slow to run live: it can't be a filter layer. Default true. */
  layer?: boolean;
  /** In dialog order; at most 20. */
  settings: Setting[];
}

export interface PackManifest {
  imijPack: 1;
  /** Lowercase letters, digits and hyphens, 3 to 24 characters, starting with a letter. */
  id: string;
  name: string;
  /** Semantic version, such as 1.2.0. */
  version: string;
  author: string;
  homepage?: string;
  /** The oldest Imij it runs on. */
  minImij: string;
  /** 1: 8-bit pixels. 2: 16-bit pixels (Imij 2.1 or later: set `minImij` to 2.1.0). */
  api: 1 | 2;
  /** At most 50. */
  filters: FilterManifest[];
}
