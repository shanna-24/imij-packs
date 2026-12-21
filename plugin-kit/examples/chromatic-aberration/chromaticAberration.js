// API 1 (its manifest says "api": 1): 8-bit values, 0 to 255, in every Imij with packs. For 16 bits, see soft-contrast.
// An area filter: each output pixel reads pixels around it. `margin` says how far, so Imij hands over enough of the
// image around each band. Red is read from nearer the centre (so it moves out), blue from further out (so it moves in).
export default {
  margin(settings) {
    return Math.ceil(settings.amount);
  },
  apply(src, out, settings, ctx) {
    const cx = ctx.image.width / 2, cy = ctx.image.height / 2;
    const corner = Math.hypot(cx, cy) || 1;
    // Reads channel c at image position (x, y), clamped to what src holds (src is clipped to the image).
    const read = (x, y, c) => {
      const sx = Math.min(src.width - 1, Math.max(0, Math.round(x) - src.x));
      const sy = Math.min(src.height - 1, Math.max(0, Math.round(y) - src.y));
      return src.data[(sy * src.width + sx) * 4 + c];
    };
    for (let y = 0; y < out.height; y++) {
      for (let x = 0; x < out.width; x++) {
        const ix = out.x + x, iy = out.y + y; // this pixel's place in the image
        const dx = (ix - cx) / corner, dy = (iy - cy) / corner;
        const shift = settings.amount; // pixels at the corners, less towards the centre
        const o = (y * out.width + x) * 4;
        out.data[o] = read(ix - dx * shift, iy - dy * shift, 0);
        out.data[o + 1] = read(ix, iy, 1);
        out.data[o + 2] = read(ix + dx * shift, iy + dy * shift, 2);
        out.data[o + 3] = read(ix, iy, 3);
      }
    }
  },
};
