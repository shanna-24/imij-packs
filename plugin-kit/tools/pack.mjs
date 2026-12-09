#!/usr/bin/env node
// Zips a filter pack folder as <id>-<version>.imijpack, ready to share or to double-click into Imij.
//
//   node plugin-kit/tools/pack.mjs path/to/my-pack [output folder]
//
// It checks the manifest with Imij's rules first (it doesn't run the filters: use validate.mjs for that). The files go
// at the top of the zip, with no folder. Rename an .imijpack to .zip to look inside one.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { parseManifest } from './manifest.mjs';

/** A zip of `files` (name → bytes), deflated, with fixed timestamps so the same pack always makes the same file. */
export function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, bytes] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, 'utf8');
    const packed = deflateRawSync(bytes, { level: 9 });
    const crc = crc32(bytes);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4); // version needed
    header.writeUInt16LE(0x0800, 6); // UTF-8 names
    header.writeUInt16LE(8, 8); // deflate
    header.writeUInt16LE(0, 10); // time
    header.writeUInt16LE(0x21, 12); // date: 1 January 1980
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(packed.length, 18);
    header.writeUInt32LE(bytes.length, 22);
    header.writeUInt16LE(nameBytes.length, 26);
    locals.push(header, nameBytes, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    header.copy(entry, 8, 6, 26); // flags, method, time, date, crc, sizes
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE((0o100644 << 16) >>> 0, 38); // a plain file, rw-r--r--
    entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBytes);
    offset += header.length + nameBytes.length + packed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

/** Packs folder `dir` into `outDir` (default: beside it); returns the file written. Throws with the reason if it can't. */
export function packFolder(dir, outDir = resolve(dir, '..')) {
  const names = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && e.name !== '.DS_Store').map((e) => e.name).sort();
  const json = JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8'));
  const parsed = parseManifest(json, names);
  if (!parsed.ok) throw new Error(parsed.problem);
  const files = Object.fromEntries(names.map((n) => [n, readFileSync(resolve(dir, n))]));
  const out = resolve(outDir, `${parsed.pack.id}-${parsed.pack.version}.imijpack`);
  writeFileSync(out, zip(files));
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dir, outDir] = process.argv.slice(2);
  if (!dir) {
    console.error('Usage: node pack.mjs <pack folder> [output folder]');
    process.exit(2);
  }
  try {
    console.log(`Wrote ${packFolder(resolve(dir), outDir && resolve(outDir))}`);
  } catch (err) {
    console.error(`Couldn't pack it: ${err.message}`);
    process.exit(1);
  }
}
