import test from 'node:test';
import assert from 'node:assert/strict';
import { stickVector, tiltAxes, tiltToStick, touchText, isPhoneDevice } from '../docs/js/touch.js';

test('stick vector scales by radius and clamps to the unit circle', () => {
  assert.deepEqual(stickVector(0, 0, 58), { x: 0, y: 0 });
  assert.deepEqual(stickVector(29, 0, 58), { x: 0.5, y: 0 });
  const far = stickVector(300, 400, 58);
  assert.ok(Math.abs(Math.hypot(far.x, far.y) - 1) < 1e-9);
  assert.ok(Math.abs(far.x - 0.6) < 1e-9 && Math.abs(far.y - 0.8) < 1e-9);
  assert.ok(stickVector(0, 30, 58).y > 0, 'finger below centre pulls back');
});

test('tilt axes follow the screen orientation', () => {
  assert.deepEqual(tiltAxes(10, -5, 90), { roll: 10, pitch: -5 });
  assert.deepEqual(tiltAxes(10, -5, 270), { roll: -10, pitch: 5 });
  assert.deepEqual(tiltAxes(10, -5, 0), { roll: -5, pitch: -10 });
  assert.deepEqual(tiltAxes(10, -5, 180), { roll: 5, pitch: 10 });
  assert.deepEqual(tiltAxes(10, -5, -90), tiltAxes(10, -5, 270), 'negative angles wrap');
});

test('tilt to stick: dead zone, full range, pitch sign', () => {
  const n = { roll: 0, pitch: -30 };
  assert.deepEqual(tiltToStick({ roll: 1.5, pitch: -31 }, n), { x: 0, y: 0 });
  assert.equal(tiltToStick({ roll: 40, pitch: -30 }, n).x, 1);
  assert.equal(tiltToStick({ roll: -25, pitch: -30 }, n).x, -1);
  assert.ok(tiltToStick({ roll: 0, pitch: -10 }, n).y < 0, 'tipping the top away pushes the nose down');
  assert.ok(tiltToStick({ roll: 0, pitch: -50 }, n).y > 0, 'tipping it back pulls up');
  const half = tiltToStick({ roll: 13.5, pitch: -30 }, n).x;
  assert.ok(half > 0.45 && half < 0.55);
});

test('keyboard hints are reworded for touch', () => {
  assert.equal(touchText('HOLD [B] TO BRAKE'), 'HOLD BRAKE');
  assert.equal(touchText('GREASED IT! PRESS [C] OR D-PAD DOWN TO RETRY'), 'GREASED IT! TAP RETRY TO GO AGAIN');
  assert.equal(touchText('GEAR UP [G]'), 'GEAR UP');
  assert.equal(touchText('NO KEYS HERE'), 'NO KEYS HERE');
});

test('phone detection needs a coarse pointer and a small screen', () => {
  const fake = (coarse, w, h) => ({ matchMedia: () => ({ matches: coarse }), screen: { width: w, height: h } });
  assert.equal(isPhoneDevice(fake(true, 412, 915)), true);
  assert.equal(isPhoneDevice(fake(true, 820, 1180)), false, 'tablet');
  assert.equal(isPhoneDevice(fake(false, 412, 915)), false, 'mouse');
  assert.equal(isPhoneDevice({}), false);
});
