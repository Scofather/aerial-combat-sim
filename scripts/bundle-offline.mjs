#!/usr/bin/env node
// Builds the release files from docs/: the single-file offline game (docs/AerialCombatSim-Offline.html),
// the service worker cache name, and the game zip (docs/downloads/AerialCombatSim-Game-Bundle.zip).
// tests/offline-bundle.test.mjs fails when the committed files don't match what this would build.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stampCacheName } from './cache-version.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const rootDir = path.resolve(__dirname, '..');
export const docsDir = path.join(rootDir, 'docs');
export const offlinePath = path.join(docsDir, 'AerialCombatSim-Offline.html');
export const zipPath = path.join(docsDir, 'downloads', 'AerialCombatSim-Game-Bundle.zip');
const ZIP_ROOT = 'ArchipelagoFlightSandbox/';

const moduleOrder = [
  'js/math3d.js',
  'js/physics.js',
  'js/meshes.js',
  'js/renderer.js',
  'js/audio.js',
  'js/ai.js',
  'js/hud.js',
  'js/scoring.js',
  'js/approach.js',
  'js/input.js',
  'js/challenges.js',
  'js/ghost.js',
  'js/touch.js',
  'js/game.js'
];

/** The offline single-file HTML for the current docs/. */
export function buildOfflineHtml() {
  const css = fs.readFileSync(path.join(docsDir, 'css/styles.css'), 'utf8');
  let combinedJs = '(function() {\n"use strict";\nwindow.__AERIAL_OFFLINE_BUNDLE__ = true;\n\n';
  for (const rel of moduleOrder) {
    let code = fs.readFileSync(path.join(docsDir, rel), 'utf8');
    // Strip ES module imports and export keywords since all symbols are distinct in bundle scope
    code = code.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
    code = code.replace(/^\s*export\s+(class|function|const|let|var)\s+/gm, '$1 ');
    combinedJs += `// --- ${rel} ---\n${code}\n\n`;
  }
  combinedJs += '})();\n';

  let html = fs.readFileSync(path.join(docsDir, 'index.html'), 'utf8');
  html = html.replace(
    /<link\s+rel="stylesheet"\s+href="\.\/css\/styles\.css"\s*\/?>/,
    () => `<style>\n${css}\n</style>`
  );
  return html.replace(
    /<script\s+type="module"\s+src="\.\/js\/game\.js"><\/script>/,
    () => `<script>\n${combinedJs}\n</script>`
  );
}

/** [zip entry name, file path] for everything in the game zip: docs/ (minus downloads/) and the README. */
export function zipSources() {
  const out = [[`${ZIP_ROOT}README.md`, path.join(rootDir, 'README.md')]];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (full !== path.dirname(zipPath)) walk(full); } else {
        out.push([ZIP_ROOT + path.relative(docsDir, full).split(path.sep).join('/'), full]);
      }
    }
  };
  walk(docsDir);
  return out;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A deflate zip of `files` ([name, Buffer]), with a fixed date so rebuilds of the same files match. */
function makeZip(files) {
  const DOS_TIME = 0;
  const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // UTF-8 names
    head.writeUInt16LE(8, 8);      // deflate
    head.writeUInt16LE(DOS_TIME, 10);
    head.writeUInt16LE(DOS_DATE, 12);
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    head.copy(central, 6, 4, 30); // version needed .. name length are the same fields
    central.writeUInt32LE(offset, 42);
    locals.push(head, nameBuf, packed);
    centrals.push(central, nameBuf);
    offset += head.length + nameBuf.length + packed.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

/** Map of entry name -> CRC-32 from a zip's central directory. */
export function zipEntries(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    const nameLen = buf.readUInt16LE(p + 28);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (!name.endsWith('/')) out.set(name, buf.readUInt32LE(p + 16));
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = buildOfflineHtml();
  fs.writeFileSync(offlinePath, html, 'utf8');
  console.log(`Bundled standalone offline game -> ${offlinePath} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
  console.log(`Service worker cache -> ${stampCacheName(docsDir)}`);
  // Last: the zip holds the offline file and sw.js written above.
  const zip = makeZip(zipSources().map(([name, file]) => [name, fs.readFileSync(file)]));
  fs.writeFileSync(zipPath, zip);
  console.log(`Game zip -> ${zipPath} (${(zip.length / 1024).toFixed(1)} KB)`);
}
