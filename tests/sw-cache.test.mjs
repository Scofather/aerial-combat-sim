// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentCacheName, expectedCacheName } from '../scripts/cache-version.mjs';

const docsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');

test('sw.js cache name matches the app shell (run node scripts/bundle-offline.mjs)', () => {
  assert.equal(currentCacheName(docsDir), expectedCacheName(docsDir));
});
