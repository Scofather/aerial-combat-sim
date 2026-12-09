// Dogfight AI Pilot controller operating directly on FlightPhysicsBody flight controls
import { Vec3, Quat } from './math3d.js';
import { sampleTerrainHeight } from './physics.js';

export function updateEnemyAI(enemy, player, incomingMissile, fixedDt, callbacks) {
  if (!enemy.alive) return;

  const body = enemy.body;
  const pos = body.position;
  const invOri = Quat.conjugate(body.orientation);

  enemy.aiTimer = (enemy.aiTimer || 0) + fixedDt;
  enemy.gunCooldown = Math.max(0, (enemy.gunCooldown || 0) - fixedDt);
  enemy.missileCooldown = Math.max(0, (enemy.missileCooldown || 0) - fixedDt);
  enemy.flareCooldown = Math.max(0, (enemy.flareCooldown || 0) - fixedDt);

  // 1. Decide desired 3D target point
  const terrainY = Math.max(0, sampleTerrainHeight(pos.x, pos.z));
  const minSafeAlt = terrainY + 260;

  let desiredDirWorld;
  let throttle = 0.82;
  let wantGun = false;
  let wantMissile = false;

  const toPlayer = Vec3.sub(player.body.position, pos);
  const distToPlayer = Vec3.length(toPlayer);

  // Emergency terrain pull-up
  if (pos.y < minSafeAlt || (pos.y < minSafeAlt + 180 && body.velocity.y < -25)) {
    const awayFromGround = Vec3.normalizeSafe({
      x: body.velocity.x * 0.6,
      y: Math.max(140, Math.abs(body.velocity.y) + 120),
      z: body.velocity.z * 0.6
    });
    desiredDirWorld = awayFromGround;
    throttle = 1.0;
  } else if (incomingMissile && Vec3.distance(incomingMissile.position, pos) < 950) {
    // Evasive break-turn perpendicular to incoming missile + flare release
    const mDir = Vec3.normalizeSafe(incomingMissile.velocity);
    const breakVec = Vec3.normalizeSafe(Vec3.cross(mDir, { x: 0, y: 1, z: 0 }), { x: 1, y: 0, z: 0 });
    desiredDirWorld = Vec3.normalizeSafe(Vec3.add(breakVec, { x: 0, y: 0.32, z: 0 }));
    throttle = 1.0;

    if (enemy.flaresLeft > 0 && enemy.flareCooldown <= 0 && Vec3.distance(incomingMissile.position, pos) < 520) {
      enemy.flareCooldown = 4.5;
      callbacks.deployFlare(enemy);
    }
  } else if (player.alive) {
    // Lead-pursuit intercept point
    const muzzleSpeed = body.spec.gunMuzzleSpeed;
    const tLead = Math.min(2.2, distToPlayer / muzzleSpeed);
    const leadPos = Vec3.addScaled(player.body.position, player.body.velocity, tLead);

    // If way too close (< 190m), break off temporarily to avoid mid-air collision and reset merge
    if (distToPlayer < 190) {
      const weaveSign = (enemy.id % 2 === 0) ? 1 : -1;
      const offset = { x: -toPlayer.z * weaveSign, y: 120, z: toPlayer.x * weaveSign };
      desiredDirWorld = Vec3.normalizeSafe(offset);
      throttle = 0.94;
    } else {
      desiredDirWorld = Vec3.normalizeSafe(Vec3.sub(leadPos, pos));
      // Modulate throttle for energy management
      throttle = distToPlayer > 900 ? 0.96 : (distToPlayer < 380 ? 0.62 : 0.82);
    }

    // Check firing envelope
    const forward = body.getForward();
    const aimCos = Vec3.dot(forward, desiredDirWorld);

    if (distToPlayer < 920 && aimCos > 0.965 && enemy.gunCooldown <= 0) {
      // Burst control so AI fires realistic bursts
      if (Math.sin(enemy.aiTimer * 3.4 + enemy.id) > -0.25) {
        wantGun = true;
      }
    }

    if (
      enemy.skill >= 2 &&
      enemy.missilesLeft > 0 &&
      enemy.missileCooldown <= 0 &&
      distToPlayer > 550 &&
      distToPlayer < 2600 &&
      aimCos > 0.95
    ) {
      wantMissile = true;
      enemy.missileCooldown = 9.5;
    }
  } else {
    // Orbit airbase island
    const orbitTarget = {
      x: Math.cos(enemy.aiTimer * 0.15 + enemy.id) * 2200,
      y: 1200,
      z: Math.sin(enemy.aiTimer * 0.15 + enemy.id) * 2200
    };
    desiredDirWorld = Vec3.normalizeSafe(Vec3.sub(orbitTarget, pos));
  }

  // 2. Transform desired world direction into aircraft's local coordinate frame
  // Local frame: +Z forward, +Y up, +X port (left), -X starboard (right)
  const localDir = Quat.transformVec3(desiredDirWorld, invOri);

  // Bank-to-turn flight controller:
  // Roll until target lies in the aircraft's +Y/+Z vertical pitch plane, then pull pitch!
  const targetRightOffset = -localDir.x; // positive when target is to starboard (right)
  let rollCmd = 0;
  let pitchCmd = 0;
  let yawCmd = 0;

  const lateralMag = Math.hypot(targetRightOffset, localDir.y);
  if (lateralMag > 0.03) {
    // Angle from +Y (pull-up vector) toward starboard
    const desiredRollErr = Math.atan2(targetRightOffset, localDir.y);
    rollCmd = Math.max(-1, Math.min(1, desiredRollErr * 1.65));
  } else {
    // Wings-level bias when nearly on target
    const worldUpLocal = Quat.transformVec3({ x: 0, y: 1, z: 0 }, invOri);
    rollCmd = Math.max(-0.5, Math.min(0.5, -worldUpLocal.x * 0.9));
  }

  // Pull up when target is above nose (localDir.y > 0) or behind nose once banked
  const angleOffNose = Math.acos(Math.max(-1, Math.min(1, localDir.z)));
  if (localDir.z < 0.2) {
    // Target behind: pull hard if reasonably aligned in roll, avoid deep stall
    pitchCmd = body.telemetry.isStalling ? -0.35 : 0.88 * (enemy.skillScale || 0.85);
  } else {
    pitchCmd = Math.max(-0.85, Math.min(1.0, localDir.y * 2.4));
    if (body.telemetry.isStalling) {
      pitchCmd = Math.min(pitchCmd, -0.25);
      throttle = 1.0;
    }
  }

  // Fine rudder coordination for gun tracking
  if (angleOffNose < 0.35) {
    yawCmd = Math.max(-0.7, Math.min(0.7, targetRightOffset * 1.4));
  }

  enemy.throttle = throttle;
  body.stepWithControls(
    fixedDt,
    throttle,
    pitchCmd * (enemy.skillScale || 0.85),
    rollCmd * (enemy.skillScale || 0.85),
    yawCmd
  );

  enemy.propAngle = (enemy.propAngle || 0) + (18 + throttle * 26) * fixedDt;

  if (wantGun) {
    callbacks.fireGun(enemy, true);
  }
  if (wantMissile) {
    callbacks.fireMissile(enemy, player, true);
  }
}
