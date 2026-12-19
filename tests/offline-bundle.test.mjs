// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildOfflineHtml, offlinePath, zipPath, zipSources, zipEntries, crc32 } from '../scripts/bundle-offline.mjs';

const REBUILD = 'stale: run node scripts/bundle-offline.mjs';

test('offline HTML matches docs/', () => {
  assert.ok(fs.readFileSync(offlinePath, 'utf8') === buildOfflineHtml(), REBUILD);
});

test('game zip holds the current files', () => {
  const want = new Map(zipSources().map(([name, file]) => [name, crc32(fs.readFileSync(file))]));
  assert.deepEqual(zipEntries(fs.readFileSync(zipPath)), want, REBUILD);
});
