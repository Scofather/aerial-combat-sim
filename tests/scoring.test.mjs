// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreLanding, stallSpeed, stripIdFor, gradeFor, RingRun, Records, formatRunTime, formatDelta } from '../docs/js/scoring.js';
import { AircraftPresets } from '../docs/js/physics.js';

const vs = 50; // stall speed (m/s) used below
const td = (o) => ({
  surfaceType: 'runway', gearDown: true, arrested: false, verticalSpeed: -0.6,
  x: 0, z: -880 + 300, velocityZ: 65, groundSpeed: 65, stallSpeed: vs, ...o
});

test('perfect runway landing scores 100', () => {
  const r = scoreLanding(td({}));
  assert.equal(r.scored, true);
  assert.equal(r.stripId, 'mainRunway');
  assert.equal(r.total, 100);
  assert.equal(r.grade, 'GREASER');
});

test('sink rate drives the biggest share', () => {
  const soft = scoreLanding(td({ verticalSpeed: -0.8 })).parts[0].points;
  const firm = scoreLanding(td({ verticalSpeed: -2.4 })).parts[0].points;
  const slam = scoreLanding(td({ verticalSpeed: -5 })).parts[0].points;
  assert.deepEqual([soft, firm, slam], [40, 20, 0]);
});

test('centreline offset reports side and loses points', () => {
  const r = scoreLanding(td({ x: 12 }));
  const c = r.parts.find((p) => p.label === 'Centreline');
  assert.match(c.detail, /12\.0 m left/, '+x is the pilot\'s left when heading north');
  assert.match(scoreLanding(td({ x: 12, velocityZ: -65, z: 880 - 300 })).parts[1].detail, /12\.0 m right/, 'and right heading south');
  assert.ok(c.points < 25 && c.points > 0);
  assert.equal(scoreLanding(td({ x: -50 })).parts[1].points, 0);
});

test('touchdown zone measured from the threshold you approached', () => {
  // Southbound landing: threshold is the north end (z = 880).
  const south = scoreLanding(td({ velocityZ: -60, z: 880 - 300 }));
  assert.equal(south.parts[2].points, 20);
  assert.match(south.parts[2].detail, /300 m past/);
  const short = scoreLanding(td({ z: -900 }));
  assert.equal(short.parts[2].points, 0);
  assert.match(short.parts[2].detail, /SHORT/);
  const long = scoreLanding(td({ z: -880 + 900 }));
  assert.equal(long.parts[2].points, 0);
});

test('speed band 1.1-1.5x stall gets full marks', () => {
  assert.equal(scoreLanding(td({ groundSpeed: 55 })).parts[3].points, 15);
  assert.equal(scoreLanding(td({ groundSpeed: 75 })).parts[3].points, 15);
  assert.equal(scoreLanding(td({ groundSpeed: 45 })).parts[3].points, 0, 'at stall');
  assert.equal(scoreLanding(td({ groundSpeed: 105 })).parts[3].points, 0, 'over 2x stall');
  assert.match(scoreLanding(td({})).parts[3].detail, /126 kt \(1\.30× stall\)/);
});

test('stall speeds match the physics model', () => {
  const kt = (spec, flaps) => Math.round(stallSpeed(spec, flaps) * 1.94384);
  assert.equal(kt(AircraftPresets.BushProp, 1), 45);
  assert.equal(kt(AircraftPresets.ModernJet, 1), 98);
  assert.ok(kt(AircraftPresets.ModernJet, 0) > kt(AircraftPresets.ModernJet, 1), 'flaps lower the stall speed');
});

test('belly landing scores zero', () => {
  const r = scoreLanding(td({ gearDown: false }));
  assert.equal(r.total, 0);
  assert.equal(r.grade, 'BELLY LANDING');
});

test('terrain and water are not scored', () => {
  assert.deepEqual(scoreLanding(td({ surfaceType: 'terrain' })), { scored: false, reason: 'OFF-AIRPORT' });
  assert.deepEqual(scoreLanding(td({ surfaceType: 'water' })), { scored: false, reason: 'WATER' });
});

test('mountain strip and carrier are recognised', () => {
  assert.equal(stripIdFor('runway', 0, 8300), 'mountainStrip');
  assert.equal(stripIdFor('carrier', 2450, 1900), 'carrier');
  const trap = scoreLanding(td({ surfaceType: 'carrier', x: 2451, z: 1800, arrested: true, verticalSpeed: -3.2 }));
  assert.equal(trap.stripId, 'carrier');
  assert.equal(trap.parts[0].detail, 'TRAPPED');
  assert.ok(trap.total >= 90, `trap scored ${trap.total}`);
  const bolter = scoreLanding(td({ surfaceType: 'carrier', x: 2450, z: 1800, arrested: false, verticalSpeed: -3.2 }));
  assert.equal(bolter.total, trap.total - 35);
});

test('grades', () => {
  assert.deepEqual([95, 80, 60, 40, 10].map(gradeFor), ['GREASER', 'GREAT', 'GOOD', 'FIRM', 'ROUGH']);
});

test('ring run counts gates in order and times from gate 1', () => {
  const run = new RingRun(3);
  assert.equal(run.pass(1, 5), null, 'gate 2 before gate 1 is ignored');
  assert.deepEqual(run.pass(0, 10), { gate: 0, split: 0, finished: false });
  assert.equal(run.elapsed(14), 4);
  assert.equal(run.pass(2, 15), null, 'skipping a gate is ignored');
  assert.deepEqual(run.pass(1, 20), { gate: 1, split: 10, finished: false });
  const done = run.pass(2, 31.5);
  assert.equal(done.finished, true);
  assert.equal(done.total, 21.5);
  assert.deepEqual(done.splits, [0, 10, 21.5]);
  assert.equal(run.running, false, 'run resets after finishing');
  assert.equal(run.nextGate, 0);
});

test('tainted runs are reported as such', () => {
  const run = new RingRun(2);
  run.pass(0, 0);
  run.tainted = true;
  assert.equal(run.pass(1, 9).tainted, true);
});

test('records keep the best landing and the fastest run per aircraft', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const rec = new Records(storage);
  assert.equal(rec.submitLanding('mainRunway', 70), null);
  assert.equal(rec.submitLanding('mainRunway', 60), 70);
  assert.equal(rec.bestLanding('mainRunway'), 70);
  rec.submitLanding('mainRunway', 88);
  assert.equal(new Records(storage).bestLanding('mainRunway'), 88, 'persists across instances');

  assert.equal(rec.submitRun('ModernJet', 120, [0, 60, 120]), null);
  assert.equal(rec.submitRun('ModernJet', 130, [0, 70, 130]).total, 120);
  assert.equal(rec.bestRun('ModernJet').total, 120);
  assert.equal(rec.bestRun('BushProp'), null);
});

test('records survive broken storage', () => {
  const rec = new Records({ getItem: () => '{not json', setItem: () => { throw new Error('quota'); } });
  assert.equal(rec.submitLanding('carrier', 50), null);
  assert.equal(rec.bestLanding('carrier'), 50);
});

test('time formatting', () => {
  assert.equal(formatRunTime(83.456), '1:23.46');
  assert.equal(formatRunTime(5), '0:05.00');
  assert.equal(formatDelta(-1.234), '−1.23');
  assert.equal(formatDelta(0.5), '+0.50');
});
