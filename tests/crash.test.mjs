import test from 'node:test';
import assert from 'node:assert/strict';

import {
  classifyCrashSeverity,
  FlightPhysicsBody,
  AircraftPresets,
  createDefaultSandboxEnv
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

// game.js boots on DOMContentLoaded, which never fires here, so only the class is loaded.
globalThis.document = { readyState: 'loading', getElementById: () => null };
globalThis.window = { addEventListener() {} };
const { FlightSandboxGame } = await import('../docs/js/game.js');

/** The real game methods on a flying jet, without the constructor's DOM and renderer. */
function flyingGame() {
  const game = Object.create(FlightSandboxGame.prototype);
  const body = new FlightPhysicsBody(AircraftPresets.ModernJet, { x: 3250, y: 300, z: 0 }, { x: 0, y: 0, z: 150 });
  Object.assign(game, {
    player: { body, throttle: 0.7, propAngle: 0 },
    keys: new Set(), controls: {}, elapsedTime: 10, wrecked: false, wreckInfo: null,
    challenge: null, results: [], banners: [], audio: { playTouchdown() {} },
    showBanner(text) { this.banners.push(text); },
    completeChallenge(result) { this.results.push(result); this.challenge = null; },
    emitAircraftSmokeAndVortices() {}
  });
  game.env = { ...createDefaultSandboxEnv(), crashBounce: false };
  return game;
}

function ditch(game) {
  const { body } = game.player;
  Object.assign(body.position, { x: 3250, y: 1, z: 0 });
  Object.assign(body.velocity, { x: 0, y: -40, z: 20 });
  body.onGround = false;
  for (let i = 0; i < 30 && !game.wrecked; i++) game.stepPlayerControls(1 / 60);
}

test('a wreck ignores the throttle and stays put until recovered', () => {
  const game = flyingGame();
  ditch(game);
  assert.equal(game.wrecked, true);
  assert.equal(game.player.body.telemetry.speed, 0);
  const at = { ...game.player.body.position };
  game.keys.add('ShiftLeft');
  game.player.throttle = 1; // as the mouse wheel or touch slider would set it
  for (let i = 0; i < 120; i++) game.stepPlayerControls(1 / 60);
  assert.equal(game.player.throttle, 0);
  assert.deepEqual({ ...game.player.body.position }, at);

  game.recoverAttitude();
  assert.equal(game.wrecked, false);
  assert.equal(game.wreckInfo, null);
  game.stepPlayerControls(1 / 60);
  assert.ok(game.player.throttle > 0);
  assert.ok(game.player.body.position.y > 100);
});

test('every crash counts: a second one after recovering also fails a landing challenge', () => {
  const game = flyingGame();
  ditch(game);
  game.recoverAttitude();
  game.challenge = { def: { kind: 'landing' } };
  ditch(game);
  assert.equal(game.wrecked, true);
  assert.equal(game.results.length, 1);
  assert.equal(game.results[0].stars, 0);
  assert.equal(game.banners.filter((b) => b.includes('WRECK')).length, 2);
});

test('altitude boost clears a wreck', () => {
  const game = flyingGame();
  ditch(game);
  game.boostAltitude(600);
  assert.equal(game.wrecked, false);
});

test('crashes are off by default: the aircraft bounces instead', () => {
  const game = flyingGame();
  game.env = createDefaultSandboxEnv();
  ditch(game);
  assert.equal(game.wrecked, false);
});
