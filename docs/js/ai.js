// Friendly Formation Wingman AI Pilot operating on FlightPhysicsBody
import { Vec3, Quat } from './math3d.js';
import { sampleTerrainHeight } from './physics.js';

export function updateFormationWingman(wingman, leader, slotIndex, fixedDt, env, timeSec) {
  const body = wingman.body;
  const pos = body.position;
  const invOri = Quat.conjugate(body.orientation);

  // Formation slot offset relative to player leader (+1 = starboard echelon, -1 = port echelon)
  const side = (slotIndex % 2 === 0) ? 1 : -1;
  const tier = Math.floor(slotIndex / 2) + 1;
  const leaderRight = leader.body.getRight();
  const leaderFwd = leader.body.getForward();
  const leaderUp = leader.body.getUp();

  const slotWorld = Vec3.add(
    leader.body.position,
    Vec3.add(
      Vec3.scale(leaderRight, side * 26 * tier),
      Vec3.add(Vec3.scale(leaderFwd, -22 * tier), Vec3.scale(leaderUp, 3 * tier))
    )
  );

  // Aim slightly ahead of the formation slot along leader's velocity so wingman tracks smoothly without oscillation
  const lookAheadPoint = Vec3.addScaled(slotWorld, leader.body.velocity, 0.85);
  const toSlot = Vec3.sub(lookAheadPoint, pos);
  const distToSlot = Vec3.length(toSlot);

  const terrainY = Math.max(0, sampleTerrainHeight(pos.x, pos.z));
  const minSafeAlt = terrainY + 45;

  let desiredDirWorld;
  let throttle = leader.throttle;

  if (pos.y < minSafeAlt && !leader.body.onGround) {
    desiredDirWorld = Vec3.normalizeSafe({
      x: body.velocity.x * 0.7,
      y: Math.max(80, Math.abs(body.velocity.y) + 80),
      z: body.velocity.z * 0.7
    });
    throttle = 1.0;
  } else {
    desiredDirWorld = distToSlot > 12
      ? Vec3.normalizeSafe(toSlot)
      : leaderFwd;

    // Speed matching proportional throttle
    const alongLeader = Vec3.dot(Vec3.sub(slotWorld, pos), leaderFwd);
    throttle = Math.max(0.10, Math.min(1.0, leader.throttle + alongLeader * 0.0045 + (distToSlot > 140 ? 0.25 : 0)));
  }

  const localDir = Quat.transformVec3(desiredDirWorld, invOri);
  const targetRightOffset = -localDir.x;

  let rollCmd = 0;
  let pitchCmd = 0;
  let yawCmd = 0;

  if (distToSlot < 45 && localDir.z > 0.85) {
    // Close to slot: match leader bank smoothly and use gentle trim
    const leaderUpLocal = Quat.transformVec3(leaderUp, invOri);
    rollCmd = Math.max(-1, Math.min(1, -leaderUpLocal.x * 1.4 + targetRightOffset * 1.1));
    pitchCmd = Math.max(-0.8, Math.min(0.9, localDir.y * 2.2));
    yawCmd = Math.max(-0.6, Math.min(0.6, targetRightOffset * 1.5));
  } else {
    // Rejoining formation: bank-to-turn toward slot
    const lateralMag = Math.hypot(targetRightOffset, localDir.y);
    if (lateralMag > 0.03) {
      const desiredRollErr = Math.atan2(targetRightOffset, localDir.y);
      rollCmd = Math.max(-1, Math.min(1, desiredRollErr * 1.6));
    }
    pitchCmd = localDir.z < 0.2 ? (body.telemetry.isStalling ? -0.3 : 0.85) : Math.max(-0.85, Math.min(1.0, localDir.y * 2.4));
    yawCmd = Math.max(-0.5, Math.min(0.5, targetRightOffset * 1.1));
  }

  body.gearDown = leader.body.gearDown && pos.y < terrainY + 120;
  body.flaps01 = leader.body.flaps01;
  wingman.throttle = throttle;

  body.stepSandbox(fixedDt, throttle, pitchCmd, rollCmd, yawCmd, env, timeSec);
  wingman.propAngle = (wingman.propAngle || 0) + (16 + throttle * 30) * fixedDt;
}
