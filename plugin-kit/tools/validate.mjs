#!/usr/bin/env node
// Checks a filter pack folder as Imij does, then runs each filter once on a test picture.
//
//   node plugin-kit/tools/validate.mjs path/to/my-pack
//
// It checks the folder's files and manifest.json with Imij's own rules (manifest.mjs), loads each script, and runs
// each filter with its default settings: once on the whole picture, and once split into bands as Imij splits big
// images. The two must match, or the filter's margin is too small.
//
// Use it only on packs you trust: in Node, a script runs outside Imij's sandbox and can do anything Node can.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkModule, marginOf, runJob } from './host.mjs';
import { defaults, LIMITS, OTHER_FILES, parseManifest } from './manifest.mjs';

/** The test picture: smooth gradients with some detail, partly transparent at one edge. */
export function testPicture(width = 96, height = 64) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = (x * 255) / (width - 1);
      data[i + 1] = (y * 255) / (height - 1);
      data[i + 2] = ((x ^ y) * 7) & 255;
      data[i + 3] = x < 4 ? 128 : 255;
    }
  }
  return { width, height, data };
}

/**
 * The test picture for an API 2 (16-bit) filter: the same picture in 16-bit values, with a fine ramp added so most
 * values sit between 8-bit levels, as a 16-bit image's do.
 */
export function testPicture16(width = 96, height = 64) {
  const eight = testPicture(width, height);
  const data = new Uint16Array(eight.data.length);
  for (let i = 0; i < data.length; i++) data[i] = Math.min(65535, eight.data[i] * 257 + ((i % 4 === 3) ? 0 : (i >> 2) % 251));
  return { width, height, data };
}

/** " (sort.js line 12)": the first place in `stack` inside pack folder `dir`, or nothing. */
function whereIn(stack, dir) {
  // A file:// address in Node; a plain path where a test runner loaded the script.
  const base = `(?:file://)?${resolve(dir).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`;
  const m = new RegExp(`${base}/([^/:?]+\\.m?js)(?:\\?[^:]*)?:(\\d+)`).exec(stack ?? '');
  return m ? ` (${m[1]} line ${m[2]})` : '';
}

/**
 * Runs `filter` (of plugin API `api`) on picture `pic` with `settings`, in bands of `rows` rows (or whole); the
 * result's pixels, or throws.
 */
function run(filter, pic, settings, rows, log, api) {
  const job = {
    id: 1, settings, seed: 12345, image: { width: pic.width, height: pic.height },
    src: { data: pic.data.slice(), width: pic.width, height: pic.height },
    inner: { x: 0, y: 0, width: pic.width, height: pic.height }, origin: { x: 0, y: 0 },
    ...(rows ? { bandPixels: pic.width * rows } : {}),
  };
  const { reply } = runJob(filter, job, undefined, log, api);
  if ('error' in reply) throw new Error(reply.error);
  return reply.pixels;
}

/**
 * Checks pack folder `dir`. Resolves `{ ok, problems, filters }`: what failed (with reasons), and for each filter that
 * ran, its log lines and how long it took.
 */
export async function validatePack(dir) {
  const problems = [];
  const filters = [];
  let names;
  try {
    names = readdirSync(dir).filter((n) => n !== '.DS_Store');
  } catch {
    return { ok: false, problems: [`${dir} can't be read.`], filters };
  }
  let total = 0;
  for (const name of names) {
    const stat = statSync(resolve(dir, name));
    if (!stat.isFile()) problems.push(`${name} is a folder; a pack holds only plain files.`);
    else if (!name.endsWith('.js') && !OTHER_FILES.includes(name)) problems.push(`${name} isn't a file a pack may hold.`);
    else if (name.endsWith('.js') && stat.size > LIMITS.scriptBytes) problems.push(`${name} is larger than ${LIMITS.scriptBytes / 1024} KB.`);
    total += stat.size;
  }
  if (total > LIMITS.packBytes) problems.push(`The pack is larger than ${LIMITS.packBytes / 2 ** 20} MB.`);
  let json;
  try {
    json = JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8'));
  } catch (err) {
    problems.push(`manifest.json: ${err.code === 'ENOENT' ? 'there is none' : `it isn't valid JSON (${err.message})`}`);
    return { ok: false, problems, filters };
  }
  const parsed = parseManifest(json, names);
  if (!parsed.ok) {
    problems.push(parsed.problem);
    return { ok: false, problems, filters };
  }
  const api = parsed.pack.api;
  const picture = api >= 2 ? testPicture16() : testPicture();
  for (const f of parsed.pack.filters) {
    const at = `${f.name} (${f.script})`;
    let module;
    try {
      module = await import(`${pathToFileURL(resolve(dir, f.script)).href}?t=${Date.now()}`);
    } catch (err) {
      problems.push(`${at}: the script didn't load: ${err.message}`);
      continue;
    }
    // Keeps what the filter throws, so a failure can name the script's own line.
    let thrown = null;
    const keep = (fn) => function (...args) {
      try {
        return fn.apply(this, args);
      } catch (err) {
        thrown = err;
        throw err;
      }
    };
    const original = module.default;
    let watched = original;
    if (original && typeof original === 'object' && typeof original.apply === 'function') {
      watched = Object.create(original);
      watched.apply = keep(original.apply);
      if (typeof original.margin === 'function') watched.margin = keep(original.margin);
    }
    const checked = checkModule({ default: watched }, f.kind);
    if (!checked.ok) {
      problems.push(`${at}: ${checked.problem}`);
      continue;
    }
    const settings = defaults(f);
    const log = [];
    try {
      const margin = marginOf(checked.filter, settings, picture);
      const started = performance.now();
      const whole = run(checked.filter, picture, settings, 0, (line) => log.push(line), api);
      const ms = performance.now() - started;
      const banded = run(checked.filter, picture, settings, 7, () => {}, api);
      const differs = whole.findIndex((v, i) => v !== banded[i]);
      if (differs >= 0) {
        const px = differs >> 2;
        problems.push(`${at}: split into bands, it gives a different result (first at x ${px % picture.width}, y ${Math.floor(px / picture.width)}). Its margin (${margin}) may be too small, or it uses Math.random instead of ctx.random.`);
      }
      filters.push({ id: f.id, name: f.name, margin, ms, log, ok: differs < 0 });
    } catch (err) {
      problems.push(`${at}: it failed: ${err.message}${whereIn(thrown?.stack, dir)}`);
    }
  }
  return { ok: problems.length === 0, problems, filters };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('Usage: node validate.mjs <pack folder>');
    process.exit(2);
  }
  const result = await validatePack(resolve(dir));
  for (const f of result.filters) {
    console.log(`${f.ok ? '✓' : '•'} ${f.name}: ran in ${f.ms.toFixed(1)} ms, margin ${f.margin}`);
    for (const line of f.log) console.log(`    log: ${line}`);
  }
  for (const p of result.problems) console.error(`✗ ${p}`);
  console.log(result.ok ? 'The pack passes Imij\'s checks.' : 'Fix the problems above, then run this again.');
  process.exit(result.ok ? 0 : 1);
}
