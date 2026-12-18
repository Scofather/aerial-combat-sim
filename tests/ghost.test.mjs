// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { GhostRecorder, GhostStore, sampleGhost, ghostDuration, GHOST_HZ, GHOST_MAX_SECONDS } from '../docs/js/ghost.js';

const body = (x, y, z, q = { x: 0, y: 0, z: 0, w: 1 }, gearDown = true) => ({ position: { x, y, z }, orientation: q, gearDown });
const memStorage = () => {
  const store = new Map();
  return { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), store };
};

test('recorder fills one frame per tick, quantized', () => {
  const rec = new GhostRecorder('BushProp');
  rec.sample(0, body(0.04, 100, 0));
  rec.sample(0.05, body(5, 100, 0)); // same slot: ignored
  rec.sample(0.1, body(10.123, 100, 0));
  rec.sample(0.35, body(30, 100, 0)); // skipped slots are filled
  const g = rec.finish();
  assert.equal(g.specId, 'BushProp');
  assert.equal(g.hz, GHOST_HZ);
  assert.equal(g.frames.length, 4);
  assert.equal(g.frames[0][0], 0);
  assert.equal(g.frames[1][0], 10.1);
  assert.equal(g.frames[3][0], 30);
  assert.equal(ghostDuration(g), 0.3);
});

test('recorder stops growing at the length cap', () => {
  const rec = new GhostRecorder('BushProp');
  rec.sample(GHOST_MAX_SECONDS + 100, body(0, 0, 0));
  assert.equal(rec.frames.length, GHOST_MAX_SECONDS * GHOST_HZ + 1);
});

test('playback interpolates position and rotation, null outside the run', () => {
  const rec = new GhostRecorder('ModernJet');
  const s = Math.SQRT1_2;
  rec.sample(0, body(0, 0, 0, { x: 0, y: 0, z: 0, w: 1 }));
  rec.sample(0.1, body(10, 20, 30, { x: 0, y: s, z: 0, w: s }, false));
  const g = rec.finish();
  const mid = sampleGhost(g, 0.05);
  assert.deepEqual(mid.position, { x: 5, y: 10, z: 15 });
  assert.ok(Math.abs(Math.hypot(mid.orientation.x, mid.orientation.y, mid.orientation.z, mid.orientation.w) - 1) < 1e-9);
  assert.ok(mid.orientation.y > 0.3 && mid.orientation.y < 0.4, 'halfway round');
  assert.equal(sampleGhost(g, 0.02).gearDown, true);
  assert.equal(sampleGhost(g, 0.09).gearDown, false);
  assert.equal(sampleGhost(g, -0.1), null);
  assert.equal(sampleGhost(g, 0.2), null);
  assert.equal(sampleGhost(null, 0), null);
});

test('playback takes the short way between opposite-sign quaternions', () => {
  const g = { v: 1, specId: 'BushProp', hz: 10, frames: [[0, 0, 0, 0, 0, 0, 1, 1], [0, 0, 0, 0, 0, 0, -1, 1]] };
  const q = sampleGhost(g, 0.05).orientation;
  assert.ok(Math.abs(Math.abs(q.w) - 1) < 1e-9, 'same rotation, no flip through zero');
});

test('store persists, validates and survives broken storage', () => {
  const storage = memStorage();
  const store = new GhostStore(storage);
  const rec = new GhostRecorder('BushProp');
  rec.sample(0, body(0, 0, 0));
  rec.sample(0.1, body(1, 0, 0));
  assert.equal(store.put('ring:BushProp', rec.finish()), true);
  assert.equal(new GhostStore(storage).get('ring:BushProp').frames.length, 2);
  assert.equal(store.put('bad', { v: 1, specId: 'x', hz: 10, frames: [[1, 2]] }), false);
  assert.equal(store.get('missing'), null);

  storage.setItem('archipelagoFlightSandbox.ghosts.v1', JSON.stringify({ good: store.get('ring:BushProp'), junk: { frames: 'no' } }));
  const reloaded = new GhostStore(storage);
  assert.ok(reloaded.get('good'));
  assert.equal(reloaded.get('junk'), null);

  assert.equal(new GhostStore({ getItem: () => '{not json', setItem: () => {} }).get('x'), null);
  const full = new GhostStore({ getItem: () => null, setItem: () => { throw new Error('quota'); } });
  assert.equal(full.put('k', rec.finish()), false);
  assert.equal(full.get('k'), null, 'a refused save is not kept');
});
