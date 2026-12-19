// Service worker cache name from a hash of the files it caches, so any change to the app shell
// renames the cache and installed phones fetch the new version.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const CACHE_LINE = /const CACHE = '[^']*';/;

/** Paths in sw.js's SHELL list, relative to docs/ ('./' is index.html, listed separately). */
function shellFiles(swSource) {
  const list = swSource.match(/const SHELL = \[([\s\S]*?)\];/)[1];
  return [...list.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
}

/** 'flight-sandbox-<hash>' for the shell files currently in `docsDir`. */
export function expectedCacheName(docsDir) {
  const sw = fs.readFileSync(path.join(docsDir, 'sw.js'), 'utf8');
  const hash = crypto.createHash('sha256');
  for (const rel of shellFiles(sw)) hash.update(rel).update(fs.readFileSync(path.join(docsDir, rel)));
  return `flight-sandbox-${hash.digest('hex').slice(0, 10)}`;
}

/** The cache name sw.js declares now. */
export function currentCacheName(docsDir) {
  const sw = fs.readFileSync(path.join(docsDir, 'sw.js'), 'utf8');
  return sw.match(CACHE_LINE)[0].split("'")[1];
}

/** Rewrites the CACHE line in sw.js; returns the name. */
export function stampCacheName(docsDir) {
  const swPath = path.join(docsDir, 'sw.js');
  const name = expectedCacheName(docsDir);
  const sw = fs.readFileSync(swPath, 'utf8');
  fs.writeFileSync(swPath, sw.replace(CACHE_LINE, `const CACHE = '${name}';`), 'utf8');
  return name;
}
