// An API 2 point filter: it gets 16-bit values (0 to 65,535) in every image, so its smooth curve keeps every level
// of a 16-bit image. Each value is made from a table of all 65,536 inputs, worked out once per run.
let table = null;
let tableFor = null;

export default {
  apply(pixels, settings) {
    const amount = settings.amount / 100;
    if (tableFor !== amount) {
      table = new Uint16Array(65536);
      for (let v = 0; v < 65536; v++) {
        const t = v / 65535;
        const s = t * t * (3 - 2 * t); // smoothstep: an S-curve through 0, ½ and 1
        // Uint16Array doesn't clamp: round and keep within 0 to 65,535 before writing.
        table[v] = Math.min(65535, Math.max(0, Math.round((t + (s - t) * amount) * 65535)));
      }
      tableFor = amount;
    }
    const d = pixels.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = table[d[i]];
      d[i + 1] = table[d[i + 1]];
      d[i + 2] = table[d[i + 2]];
      // Alpha (d[i + 3]) is left as it is.
    }
  },
};
