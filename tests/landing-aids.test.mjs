// Run: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APPROACHES, findApproach, papiWhiteCount, papiUnits, approachSpeed } from '../docs/js/approach.js';
import { readGamepad, shapeAxis } from '../docs/js/input.js';

const rwy36 = APPROACHES.find((a) => a.id === 'rwy36');
const tan = (deg) => Math.tan(deg * Math.PI / 180);
const north = { x: 0, y: -3, z: 60 };

// A point `dist` metres before the RWY 36 aim point, `angleDeg` above it, `x` metres east.
const onFinal = (dist, angleDeg, x = 0) => ({ x, y: rwy36.elevation + dist * tan(angleDeg), z: rwy36.aim.z - dist });

test('on a 3 degree final to RWY 36: on slope, on course, two white PAPI boxes', () => {
  const g = findApproach(onFinal(3000, 3), north);
  assert.equal(g.approach.id, 'rwy36');
  assert.ok(Math.abs(g.gsDeg) < 0.01);
  assert.ok(Math.abs(g.locDeg) < 0.01);
  assert.equal(g.papiWhite, 2);
  assert.equal(Math.round(g.toThresholdM), 2700, 'distance counts to the threshold, 300 m before the aim point');
});

test('PAPI goes all white when high and all red when low', () => {
  assert.equal(papiWhiteCount(rwy36, onFinal(3000, 4)), 4);
  assert.equal(papiWhiteCount(rwy36, onFinal(3000, 3.3)), 3);
  assert.equal(papiWhiteCount(rwy36, onFinal(3000, 2.7)), 1);
  assert.equal(papiWhiteCount(rwy36, onFinal(3000, 2)), 0);
  assert.ok(findApproach(onFinal(3000, 4), north).gsDeg > 0.9);
});

test('course deviation says which way to fly', () => {
  // Heading north, +x is the pilot's left, so the runway is to the right: fly right (+).
  assert.ok(findApproach(onFinal(3000, 3, 150), north).locDeg > 2);
  assert.ok(findApproach(onFinal(3000, 3, -150), north).locDeg < -2);
  // Heading south to RWY 18 the sides swap.
  const rwy18 = APPROACHES.find((a) => a.id === 'rwy18');
  const south = { x: 0, y: -3, z: -60 };
  const g = findApproach({ x: 150, y: 28 + 3000 * tan(3), z: rwy18.aim.z + 3000 }, south);
  assert.equal(g.approach.id, 'rwy18');
  assert.ok(g.locDeg < -2, 'east of RWY 18 heading south: runway is on the left');
});

test('no guidance when flying away, past the aim point or far off course', () => {
  assert.equal(findApproach(onFinal(3000, 3), { x: 0, y: 0, z: -60 }), null);
  assert.equal(findApproach({ x: 0, y: 200, z: 0 }, north), null);
  assert.equal(findApproach(onFinal(3000, 3, -1500), north), null, "west of the field: nothing ahead");
});

test('carrier approach is picked near the ship', () => {
  const g = findApproach({ x: 2450, y: 22 + 1500 * tan(3.5), z: 1820 - 1500 }, north);
  assert.equal(g.approach.id, 'cvn');
  assert.equal(g.papiWhite, 2);
});

test('PAPI boxes sit on the pilot\'s left of each runway', () => {
  assert.ok(papiUnits(rwy36).every((u) => u.x > rwy36.halfWidth));
  const rwy18 = APPROACHES.find((a) => a.id === 'rwy18');
  assert.ok(papiUnits(rwy18).every((u) => u.x < -rwy18.halfWidth));
  assert.equal(papiUnits(rwy36, () => 40)[0].y, 41.2, 'raised to the ground when it is above field elevation');
});

test('target approach speed is 1.3x stall', () => {
  assert.equal(approachSpeed(40), 52);
});

test('stick deadzone and expo curve', () => {
  assert.equal(shapeAxis(0.1), 0);
  assert.equal(shapeAxis(1), 1);
  assert.equal(shapeAxis(-1), -1);
  const half = shapeAxis(0.56);
  assert.ok(half > 0.25 && half < 0.35, `half stick is gentle (${half})`);
});

const pad = (axes, pressedIdx = [], analog = {}) => ({
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressedIdx.includes(i), value: analog[i] ?? (pressedIdx.includes(i) ? 1 : 0) }))
});

test('gamepad sticks map to the keyboard sign conventions', () => {
  const r = readGamepad(pad([1, 1, -1, 0]));
  assert.equal(r.roll, 1, 'stick right = roll right');
  assert.equal(r.pitch, 1, 'stick back = nose up');
  assert.equal(r.yaw, -1);
  assert.equal(readGamepad(pad([0, 1, 0, 0]), new Set(), { invertPitch: true }).pitch, -1);
});

test('gamepad triggers, brake and button presses fire once', () => {
  const first = readGamepad(pad([0, 0, 0, 0], [0, 1], { 7: 0.8, 6: 0.2 }));
  assert.ok(Math.abs(first.throttleRate - 0.6) < 1e-9);
  assert.equal(first.brake, true);
  assert.deepEqual(first.actions, ['flaps']);
  const held = readGamepad(pad([0, 0, 0, 0], [1]), first.pressed);
  assert.deepEqual(held.actions, [], 'holding B does not cycle flaps again');
  const next = readGamepad(pad([0, 0, 0, 0], [2, 12]), held.pressed);
  assert.deepEqual(next.actions, ['gear', 'ringRun']);
});

test('keyboard pitch builds up while held and snaps back on release', async () => {
  const { rampKeyAxis } = await import('../docs/js/input.js');
  const dt = 1 / 60;
  let v = rampKeyAxis(0, 1, dt);
  assert.equal(v, 0.25, 'first frame of a tap is a quarter');
  for (let i = 0; i < 18; i++) v = rampKeyAxis(v, 1, dt); // 0.3 s held
  assert.ok(v > 0.6 && v < 0.65, `0.3 s: ${v}`);
  for (let i = 0; i < 30; i++) v = rampKeyAxis(v, 1, dt);
  assert.equal(v, 1, 'full deflection after 0.6 s');
  assert.equal(rampKeyAxis(v, 0, dt), 0, 'release');
  assert.equal(rampKeyAxis(v, -1, dt), -0.25, 'reversal starts small the other way');
});
