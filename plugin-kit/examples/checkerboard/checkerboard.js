// API 1 (its manifest says "api": 1): 8-bit values, 0 to 255, in every Imij with packs. For 16 bits, see soft-contrast.
// A generator: it ignores the pixels it is given and draws its own. pixels.x and pixels.y say where this block sits
// in the image, so the squares line up however Imij splits the work.
export default {
  apply(pixels, settings, ctx) {
    const colours = [ctx.colour(settings.first), ctx.colour(settings.second)];
    const d = pixels.data;
    for (let y = 0; y < pixels.height; y++) {
      for (let x = 0; x < pixels.width; x++) {
        const row = Math.floor((pixels.y + y) / settings.size);
        const column = Math.floor((pixels.x + x) / settings.size);
        const c = colours[(row + column) % 2];
        const i = (y * pixels.width + x) * 4;
        d[i] = c.r;
        d[i + 1] = c.g;
        d[i + 2] = c.b;
        d[i + 3] = c.a;
      }
    }
  },
};
