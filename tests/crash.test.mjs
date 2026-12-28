import test from 'node:test';
import assert from 'node:assert/strict';

import {
  classifyCrashSeverity,
  FlightPhysicsBody,
  AircraftPresets
} from '../docs/js/physics.js';

test('classifyCrashSeverity maps water and terrain impact rates to expected tiers', () => {
  assert.equal(classifyCrashSeverity(10, 'water'), 'MAJOR');
  assert.equal(classifyCrashSeverity(25, 'water'), 'SEVERE');
  assert.equal(classifyCrashSeverity(17, 'terrain'), 'HARD');
  assert.equal(classifyCrashSeverity(22, 'terrain'), 'MAJOR');
  assert.equal(classifyCrashSeverity(31, 'terrain'), 'SEVERE');
});

test('hard terrain impact without crashBounce clamps position, zeroes velocity, and emits structured onCrash', () => {
  const spec = AircraftPresets.ModernJet || Object.values(AircraftPresets)[0];
  const body = new FlightPhysicsBody(spec, { x: 2000, y: -5, z: 2000 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 40, y: -26, z: 10 });
  body.onGround = false;

  let captured = null;
  body.resolveSurfaceContact(0.016, 0.5, false, -26, { crashBounce: false }, {
    onCrash: (reason, info) => { captured = { reason, info }; }
  });

  assert.ok(captured, 'onCrash callback should fire');
  assert.equal(captured.info.reason, captured.reason);
  assert.equal(['HARD', 'MAJOR', 'SEVERE'].includes(captured.info.severity), true);
  assert.equal(body.velocity.x, 0);
  assert.equal(body.velocity.y, 0);
  assert.equal(body.velocity.z, 0);
  assert.equal(body.onGround, true);
});
