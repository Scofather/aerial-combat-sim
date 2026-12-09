// Exact port of AircraftSpec.cs and FlightPhysicsBody.cs with angular control surfaces & telemetry
import { Vec3, Quat } from './math3d.js';

export const GRAVITY = 9.81;
export const SEA_LEVEL_AIR_DENSITY = 1.225; // kg/m^3
export const SCALE_HEIGHT_METERS = 8500.0;

export class AircraftSpec {
  constructor({
    id,
    era,
    name,
    description,
    massKg,
    wingAreaM2,
    maxThrustNewtons,
    baseDragCoeff,
    inducedDragFactor,
    liftSlope,
    stallAngleDeg,
    altitudePowerDrop,
    // Combat & Flight Control extensions
    pitchRate = 1.8,
    rollRate = 3.2,
    yawRate = 0.85,
    referenceSpeed = 160,
    maxHp = 100,
    gunFireRate = 11,
    gunMuzzleSpeed = 880,
    gunDamage = 11,
    missileCount = 6,
    flareCount = 8,
    cruiseSpeed = 180
  }) {
    this.id = id;
    this.era = era;
    this.name = name;
    this.description = description;
    this.massKg = massKg;
    this.wingAreaM2 = wingAreaM2;
    this.maxThrustNewtons = maxThrustNewtons;
    this.baseDragCoeff = baseDragCoeff;
    this.inducedDragFactor = inducedDragFactor;
    this.liftSlope = liftSlope;
    this.stallAngleDeg = stallAngleDeg;
    this.stallAngleRad = stallAngleDeg * (Math.PI / 180.0);
    this.altitudePowerDrop = altitudePowerDrop;

    this.pitchRate = pitchRate;
    this.rollRate = rollRate;
    this.yawRate = yawRate;
    this.referenceSpeed = referenceSpeed;
    this.maxHp = maxHp;
    this.gunFireRate = gunFireRate;
    this.gunMuzzleSpeed = gunMuzzleSpeed;
    this.gunDamage = gunDamage;
    this.missileCount = missileCount;
    this.flareCount = flareCount;
    this.cruiseSpeed = cruiseSpeed;
  }
}

export const AircraftPresets = {
  VintageProp: new AircraftSpec({
    id: 'VintageProp',
    era: 'WWII Piston Fighter',
    name: '1944 Prop Interceptor',
    description: 'High-lift elliptical wings for tight low-speed dogfights. Heavy quad-20mm cannons, sharp 16° stall, loses engine power rapidly above 5,000m.',
    massKg: 3200.0,
    wingAreaM2: 22.5,
    maxThrustNewtons: 18500.0,
    baseDragCoeff: 0.024,
    inducedDragFactor: 0.045,
    liftSlope: 4.8,
    stallAngleDeg: 16.0,
    altitudePowerDrop: 1.25,
    pitchRate: 2.15,
    rollRate: 3.05,
    yawRate: 1.0,
    referenceSpeed: 115,
    maxHp: 100,
    gunFireRate: 9.5,
    gunMuzzleSpeed: 820,
    gunDamage: 16,
    missileCount: 4,
    flareCount: 6,
    cruiseSpeed: 140
  }),

  ModernJet: new AircraftSpec({
    id: 'ModernJet',
    era: '4.5-Gen Air Superiority',
    name: 'Modern Twin-Engine Fighter',
    description: 'Twin-afterburner thrust dominates vertical climbs and high-altitude intercepts. Wide 22° stall margin, rotary Vulcan cannon, and 6 IR missiles.',
    massKg: 19700.0,
    wingAreaM2: 62.0,
    maxThrustNewtons: 240000.0,
    baseDragCoeff: 0.020,
    inducedDragFactor: 0.055,
    liftSlope: 4.2,
    stallAngleDeg: 22.0,
    altitudePowerDrop: 0.70,
    pitchRate: 1.85,
    rollRate: 3.65,
    yawRate: 0.82,
    referenceSpeed: 210,
    maxHp: 130,
    gunFireRate: 16.0,
    gunMuzzleSpeed: 1020,
    gunDamage: 10,
    missileCount: 6,
    flareCount: 10,
    cruiseSpeed: 240
  }),

  DeltaInterceptor: new AircraftSpec({
    id: 'DeltaInterceptor',
    era: 'Experimental Canard Delta',
    name: 'X-29 Canard Delta',
    description: 'Lightweight composite airframe with extreme roll authority and 25° high-AoA post-stall control, trading sustained turn energy for instant nose-pointing.',
    massKg: 11200.0,
    wingAreaM2: 46.0,
    maxThrustNewtons: 158000.0,
    baseDragCoeff: 0.019,
    inducedDragFactor: 0.064,
    liftSlope: 4.35,
    stallAngleDeg: 25.0,
    altitudePowerDrop: 0.65,
    pitchRate: 2.30,
    rollRate: 4.25,
    yawRate: 0.90,
    referenceSpeed: 195,
    maxHp: 110,
    gunFireRate: 14.5,
    gunMuzzleSpeed: 980,
    gunDamage: 11,
    missileCount: 8,
    flareCount: 12,
    cruiseSpeed: 235
  })
};

export class FlightPhysicsBody {
  constructor(spec, startPos, startVelocity, startOrientation = Quat.identity()) {
    this.spec = spec;
    this.position = Vec3.clone(startPos);
    this.velocity = Vec3.clone(startVelocity);
    this.orientation = Quat.normalize(startOrientation);

    // Smoothed angular rates for pilot / AI input
    this.angularRates = { pitch: 0, roll: 0, yaw: 0 };

    // Live aerodynamics telemetry
    this.telemetry = {
      speed: Vec3.length(startVelocity),
      altitude: Math.max(0, startPos.y),
      airDensity: SEA_LEVEL_AIR_DENSITY,
      aoaRad: 0,
      aoaDeg: 0,
      isStalling: false,
      liftNewtons: 0,
      dragNewtons: 0,
      thrustNewtons: 0,
      gLoad: 1.0,
      mach: 0
    };
  }

  /**
   * Advances orientation from pilot control inputs [-1..1] and runs one fixed physics step.
   */
  stepWithControls(fixedDt, throttle01, pitchInput, rollInput, yawInput) {
    const speed = Vec3.length(this.velocity);
    // Aerodynamic control surface effectiveness scales smoothly with dynamic airflow
    const speedRatio = speed / Math.max(40, this.spec.referenceSpeed);
    const authority = Math.max(0.22, Math.min(1.18, 1.0 - Math.exp(-speedRatio * 1.9)));

    // Smooth control surface deflection
    const response = Math.min(1, fixedDt * 9.5);
    this.angularRates.pitch += (pitchInput * this.spec.pitchRate * authority - this.angularRates.pitch) * response;
    this.angularRates.roll += (rollInput * this.spec.rollRate * authority - this.angularRates.roll) * response;
    this.angularRates.yaw += (yawInput * this.spec.yawRate * authority - this.angularRates.yaw) * response;

    // Gentle weathervane nose-drop when deeply stalled at very low speed
    let targetOrientation = this.orientation;
    // Pitch up (+pitchInput) rotates by negative angle around +UnitX
    if (Math.abs(this.angularRates.pitch) > 1e-5) {
      const dqPitch = Quat.fromAxisAngle({ x: 1, y: 0, z: 0 }, -this.angularRates.pitch * fixedDt);
      targetOrientation = Quat.multiply(targetOrientation, dqPitch);
    }
    // Roll right (+rollInput) rotates by positive angle around +UnitZ
    if (Math.abs(this.angularRates.roll) > 1e-5) {
      const dqRoll = Quat.fromAxisAngle({ x: 0, y: 0, z: 1 }, this.angularRates.roll * fixedDt);
      targetOrientation = Quat.multiply(targetOrientation, dqRoll);
    }
    // Yaw right (+yawInput) rotates by negative angle around +UnitY
    if (Math.abs(this.angularRates.yaw) > 1e-5) {
      const dqYaw = Quat.fromAxisAngle({ x: 0, y: 1, z: 0 }, -this.angularRates.yaw * fixedDt);
      targetOrientation = Quat.multiply(targetOrientation, dqYaw);
    }

    // Natural aerodynamic stability: slightly align nose toward velocity vector at high AoA if stick is neutral
    if (speed > 25 && Math.abs(pitchInput) < 0.08) {
      const velDir = Vec3.scale(this.velocity, 1 / speed);
      const up = Quat.transformVec3({ x: 0, y: 1, z: 0 }, targetOrientation);
      const upDot = Vec3.dot(velDir, up);
      const trimPitch = Quat.fromAxisAngle({ x: 1, y: 0, z: 0 }, upDot * 0.25 * fixedDt);
      targetOrientation = Quat.multiply(targetOrientation, trimPitch);
    }

    this.stepPhysics(fixedDt, throttle01, targetOrientation);
  }

  /**
   * Exact 1:1 port of FlightPhysicsBody.StepPhysics from src/FlightPhysicsBody.cs
   */
  stepPhysics(fixedDt, throttle01, targetRotation) {
    this.orientation = Quat.normalize(targetRotation);

    const speed = Vec3.length(this.velocity);
    const forward = Quat.transformVec3({ x: 0, y: 0, z: 1 }, this.orientation);
    const up = Quat.transformVec3({ x: 0, y: 1, z: 0 }, this.orientation);

    const velocityDir = speed > 0.01
      ? Vec3.scale(this.velocity, 1.0 / speed)
      : forward;

    // 1. AIR DENSITY (Altitude Effects)
    const altitude = Math.max(0.0, this.position.y);
    const airDensity = SEA_LEVEL_AIR_DENSITY * Math.exp(-altitude / SCALE_HEIGHT_METERS);
    const densityRatio = airDensity / SEA_LEVEL_AIR_DENSITY;

    // 2. ANGLE OF ATTACK (AoA)
    const forwardDot = Vec3.dot(velocityDir, forward);
    const upDot = Vec3.dot(velocityDir, up);
    const aoaRad = Math.atan2(-upDot, forwardDot);

    // 3. LIFT & STALL
    const liftCoeff = this.computeLiftCoefficient(aoaRad);
    const dynamicPressure = 0.5 * airDensity * speed * speed;
    const liftMagnitude = dynamicPressure * this.spec.wingAreaM2 * liftCoeff;

    let liftDir = Vec3.normalize(Vec3.cross(Vec3.cross(velocityDir, up), velocityDir));
    if (Number.isNaN(liftDir.x)) {
      liftDir = up;
    }
    const liftForce = Vec3.scale(liftDir, liftMagnitude);

    // 4. ENERGY MANAGEMENT (Drag)
    const totalDragCoeff = this.spec.baseDragCoeff + (this.spec.inducedDragFactor * liftCoeff * liftCoeff);
    const dragMagnitude = dynamicPressure * this.spec.wingAreaM2 * totalDragCoeff;
    const dragForce = Vec3.scale(velocityDir, -dragMagnitude);

    // 5. THRUST & GRAVITY
    const clampedThrottle = Math.max(0.0, Math.min(1.0, throttle01));
    const altitudeThrustFactor = Math.pow(densityRatio, this.spec.altitudePowerDrop);
    const thrustMagnitude = clampedThrottle * this.spec.maxThrustNewtons * altitudeThrustFactor;
    const thrustForce = Vec3.scale(forward, thrustMagnitude);

    const gravityForce = { x: 0.0, y: -this.spec.massKg * GRAVITY, z: 0.0 };

    // 6. APPLY FORCES (Semi-Implicit Euler Integration)
    const totalForce = {
      x: liftForce.x + dragForce.x + thrustForce.x + gravityForce.x,
      y: liftForce.y + dragForce.y + thrustForce.y + gravityForce.y,
      z: liftForce.z + dragForce.z + thrustForce.z + gravityForce.z
    };
    const invMass = 1.0 / this.spec.massKg;
    const acceleration = Vec3.scale(totalForce, invMass);

    this.velocity = Vec3.addScaled(this.velocity, acceleration, fixedDt);
    this.position = Vec3.addScaled(this.position, this.velocity, fixedDt);

    // Update Telemetry
    const nonGravityAccelUp = Vec3.dot(
      Vec3.scale({ x: liftForce.x + dragForce.x + thrustForce.x, y: liftForce.y + dragForce.y + thrustForce.y, z: liftForce.z + dragForce.z + thrustForce.z }, invMass),
      up
    );
    const speedOfSound = Math.max(295, 340.3 - 0.004 * Math.min(11000, altitude));

    this.telemetry.speed = Vec3.length(this.velocity);
    this.telemetry.altitude = Math.max(0, this.position.y);
    this.telemetry.airDensity = airDensity;
    this.telemetry.aoaRad = aoaRad;
    this.telemetry.aoaDeg = aoaRad * (180 / Math.PI);
    this.telemetry.isStalling = Math.abs(aoaRad) > this.spec.stallAngleRad && speed > 18;
    this.telemetry.liftNewtons = liftMagnitude;
    this.telemetry.dragNewtons = dragMagnitude;
    this.telemetry.thrustNewtons = thrustMagnitude;
    this.telemetry.gLoad = nonGravityAccelUp / GRAVITY;
    this.telemetry.mach = this.telemetry.speed / speedOfSound;
  }

  computeLiftCoefficient(aoaRad) {
    const absAoa = Math.abs(aoaRad);
    const sign = Math.sign(aoaRad);

    if (absAoa <= this.spec.stallAngleRad) {
      return this.spec.liftSlope * aoaRad;
    }

    // Smooth post-stall falloff so touch controls remain recoverable
    const peakLift = this.spec.liftSlope * this.spec.stallAngleRad;
    const excess = absAoa - this.spec.stallAngleRad;
    const falloff = Math.exp(-excess * 3.0);
    return sign * peakLift * falloff;
  }

  getForward() {
    return Quat.transformVec3({ x: 0, y: 0, z: 1 }, this.orientation);
  }

  getUp() {
    return Quat.transformVec3({ x: 0, y: 1, z: 0 }, this.orientation);
  }

  getRight() {
    // In +Y up, +Z forward right-handed space, starboard (screen right) is -UnitX
    return Quat.transformVec3({ x: -1, y: 0, z: 0 }, this.orientation);
  }
}

/**
 * Deterministic procedural island archipelago terrain height function (in meters above sea level 0).
 * Shared between physics collision, AI terrain avoidance, and 3D terrain mesh generation.
 */
export function sampleTerrainHeight(x, z) {
  // Central airbase island + rugged volcanic archipelago within ~18km radius
  const rCenter = Math.hypot(x, z);
  let h = -35;

  // Main airbase island near (0, 0) with flat coastal runway plateau along Z
  const island0 = Math.max(0, 1.0 - (rCenter / 2600));
  if (island0 > 0) {
    const ridge = Math.sin(x * 0.0019) * Math.cos(z * 0.0017) * 260 +
                  Math.sin(x * 0.0047 + 1.2) * Math.sin(z * 0.0041) * 95;
    let mainH = Math.pow(island0, 1.45) * (360 + ridge);
    // Flatten runway strip near x in [-120, 120], z in [-900, 900] at 28m elevation
    const rx = Math.abs(x) / 170;
    const rz = Math.abs(z) / 980;
    const runwayBlend = Math.max(0, Math.min(1, 1.35 - Math.max(rx, rz)));
    mainH = mainH * (1 - runwayBlend) + 28 * runwayBlend;
    h = Math.max(h, mainH);
  }

  // Surrounding mountain islands ring
  const islands = [
    { cx: 4800, cz: 3800, rad: 3400, peak: 1450, phase: 0.5 },
    { cx: -5200, cz: 4200, rad: 3700, peak: 1720, phase: 1.9 },
    { cx: 5600, cz: -4900, rad: 3200, peak: 1280, phase: 3.1 },
    { cx: -4600, cz: -5300, rad: 3900, peak: 1890, phase: 4.4 },
    { cx: 0, cz: 8600, rad: 4100, peak: 2240, phase: 2.6 },
    { cx: -9200, cz: -400, rad: 3500, peak: 1540, phase: 5.2 },
    { cx: 9400, cz: -600, rad: 3600, peak: 1610, phase: 1.1 }
  ];

  for (let i = 0; i < islands.length; i++) {
    const isl = islands[i];
    const d = Math.hypot(x - isl.cx, z - isl.cz);
    if (d < isl.rad) {
      const t = 1.0 - d / isl.rad;
      const detail =
        Math.sin((x + isl.phase * 400) * 0.0014) * Math.cos((z - isl.phase * 300) * 0.0015) * 0.28 +
        Math.sin(x * 0.0037 + isl.phase) * Math.cos(z * 0.0033) * 0.14 +
        Math.abs(Math.sin(x * 0.0068 - z * 0.0059)) * 0.09;
      const elev = Math.pow(t, 1.65) * isl.peak * (0.78 + detail);
      if (elev > h) h = elev;
    }
  }

  return h;
}
