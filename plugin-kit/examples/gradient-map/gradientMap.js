// API 1 (its manifest says "api": 1): 8-bit values, 0 to 255, in every Imij with packs. For 16 bits, see soft-contrast.
// A point filter: each pixel on its own. Maps its brightness to a colour between the shadows and highlights colours.
export default {
  apply(pixels, settings, ctx) {
    const a = ctx.colour(settings.shadows);
    const b = ctx.colour(settings.highlights);
    const mix = settings.amount / 100;
    const d = pixels.data;
    for (let i = 0; i < d.length; i += 4) {
      // Brightness, 0 to 1, from the sRGB values (good enough for a creative effect).
      const t = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      d[i] += (a.r + (b.r - a.r) * t - d[i]) * mix;
      d[i + 1] += (a.g + (b.g - a.g) * t - d[i + 1]) * mix;
      d[i + 2] += (a.b + (b.b - a.b) * t - d[i + 2]) * mix;
      // Alpha (d[i + 3]) is left as it is.
    }
  },
};
