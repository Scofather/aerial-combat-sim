// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHALLENGES, challengeById, starString, evaluateLanding, evaluateRun, isBetter } from '../docs/js/challenges.js';
import { scoreLanding, Records } from '../docs/js/scoring.js';
import { loadControls, saveControls, DEFAULT_CONTROLS, shapeAxis, readGamepad } from '../docs/js/input.js';
import { AircraftPresets } from '../docs/js/physics.js';
import { APPROACHES } from '../docs/js/approach.js';

const memStorage = () => {
  const store = new Map();
  return { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
};
const td = (o) => ({
  surfaceType: 'runway', gearDown: true, arrested: false, verticalSpeed: -0.6,
  x: 0, z: -580, velocityZ: 65, groundSpeed: 65, stallSpeed: 50, ...o
});

test('every challenge is well formed', () => {
  const ids = new Set();
  for (const c of CHALLENGES) {
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`);
    ids.add(c.id);
    assert.ok(AircraftPresets[c.aircraft], `${c.id}: unknown aircraft ${c.aircraft}`);
    assert.ok(c.title && c.brief, `${c.id}: needs a title and brief`);
    if (c.kind === 'landing') {
      assert.ok(APPROACHES.some((a) => a.id === c.approach), `${c.id}: unknown approach`);
      assert.equal(c.stars.length, 3);
      assert.ok(c.stars[0] < c.stars[1] && c.stars[1] < c.stars[2], `${c.id}: thresholds rise`);
    } else {
      assert.equal(c.kind, 'ringRun');
      assert.equal(c.starTimes.length, 3);
    }
  }
  assert.equal(challengeById('greaser').aircraft, 'VintageProp');
  assert.equal(challengeById('nope'), null);
});

test('starString', () => {
  assert.equal(starString(0), '☆☆☆');
  assert.equal(starString(2), '★★☆');
  assert.equal(starString(3), '★★★');
});

test('evaluateLanding gives stars by score on the right strip', () => {
  const def = challengeById('greaser');
  const good = evaluateLanding(def, scoreLanding(td()));
  assert.equal(good.stars, 3);
  assert.equal(good.reason, '');
  const hard = evaluateLanding(def, scoreLanding(td({ verticalSpeed: -4.5 })));
  assert.ok(hard.stars < 3);
});

test('evaluateLanding failures', () => {
  const def = challengeById('greaser');
  assert.equal(evaluateLanding(def, scoreLanding(td({ surfaceType: 'water' }))).reason, 'DITCHED IN THE WATER');
  assert.equal(evaluateLanding(def, scoreLanding(td({ surfaceType: 'terrain' }))).reason, 'LANDED OFF-AIRPORT');
  assert.equal(evaluateLanding(def, scoreLanding(td({ gearDown: false }))).reason, 'GEAR UP');
  const mtn = challengeById('mountainSpot');
  const wrong = evaluateLanding(mtn, scoreLanding(td()));
  assert.equal(wrong.stars, 0);
  assert.equal(wrong.reason, 'WRONG LANDING SITE');
});

test('carrier trap needs a wire', () => {
  const def = challengeById('carrierTrap');
  const deck = { surfaceType: 'carrier', x: 2450, z: 1820, velocityZ: 60, groundSpeed: 60 };
  assert.equal(evaluateLanding(def, scoreLanding(td({ ...deck, arrested: false }))).reason, 'BOLTER — NO WIRE CAUGHT');
  const trap = evaluateLanding(def, scoreLanding(td({ ...deck, arrested: true })));
  assert.ok(trap.stars > 0, JSON.stringify(trap));
});

test('evaluateRun and isBetter', () => {
  const def = challengeById('ringSprint');
  assert.equal(evaluateRun(def, 200).stars, 1);
  assert.equal(evaluateRun(def, 120).stars, 2);
  assert.equal(evaluateRun(def, 100).stars, 3);
  assert.ok(isBetter(def, 100, 120));
  assert.ok(!isBetter(def, 130, 120));
  assert.ok(isBetter(challengeById('greaser'), 90, 80));
  assert.ok(isBetter(def, 100, null));
  assert.ok(!isBetter(def, null, 100));
});

test('Records.submitChallenge keeps most stars and best value separately', () => {
  const storage = memStorage();
  const rec = new Records(storage);
  const def = challengeById('ringSprint');
  const better = (v, b) => isBetter(def, v, b);
  assert.equal(rec.submitChallenge('ringSprint', 2, 120, better), null);
  rec.submitChallenge('ringSprint', 1, 150, better);
  assert.deepEqual(rec.challenge('ringSprint'), { stars: 2, best: 120 });
  rec.submitChallenge('ringSprint', 3, 100, better);
  assert.deepEqual(new Records(storage).challenge('ringSprint'), { stars: 3, best: 100 }, 'persists');
  rec.submitChallenge('greaser', 0, null, () => true);
  assert.deepEqual(rec.challenge('greaser'), { stars: 0, best: null });
});

test('control settings load, validate and save', () => {
  const storage = memStorage();
  assert.deepEqual(loadControls(storage), DEFAULT_CONTROLS);
  saveControls(storage, { invertPitch: true, gradualKeys: false, stickResponse: 'smooth' });
  assert.deepEqual(loadControls(storage), { invertPitch: true, gradualKeys: false, stickResponse: 'smooth' });
  storage.setItem('archipelagoFlightSandbox.controls.v1', '{"invertPitch":"yes","stickResponse":"wild"}');
  assert.deepEqual(loadControls(storage), DEFAULT_CONTROLS, 'bad values fall back to defaults');
  storage.setItem('archipelagoFlightSandbox.controls.v1', '{not json');
  assert.deepEqual(loadControls(storage), DEFAULT_CONTROLS);
  assert.deepEqual(loadControls(null), DEFAULT_CONTROLS);
});

test('stick response curve and pitch inversion', () => {
  assert.equal(shapeAxis(1, 0.1, 0), 1);
  assert.equal(shapeAxis(0.05, 0.1, 0.5), 0, 'inside the deadzone');
  assert.ok(shapeAxis(0.5, 0, 0.8) < shapeAxis(0.5, 0, 0));
  const pad = { axes: [0, -1, 0, 0], buttons: [] };
  const normal = readGamepad(pad, null, { invertPitch: false });
  const inverted = readGamepad(pad, null, { invertPitch: true });
  assert.equal(normal.pitch, -inverted.pitch);
});
