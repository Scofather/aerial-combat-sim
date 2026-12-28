// Sandbox Flight Physics Engine extending FlightPhysicsBody with Gear, Flaps, Brakes, Wind, Thermals, Runways & Carrier Deck
import { Vec3, Quat } from './math3d.js';

export const BASE_GRAVITY = 9.81;
export const SEA_LEVEL_AIR_DENSITY = 1.225; // kg/m^3
export const SCALE_HEIGHT_METERS = 8500.0;

// Key sandbox airports & carrier coordinates for spawning, ground physics, and HUD navigation
export const SANDBOX_LOCATIONS = {
  mainRunway: {
    id: 'mainRunway',
    name: 'Emerald Bay Airbase',
    shortCode: 'RWY 36',
    x: 0,
    y: 28,
    z: -740,
    headingDeg: 0,
    elevation: 28
  },
  carrier: {
    id: 'carrier',
    name: 'CVN-78 Offshore Carrier',
    shortCode: 'CARRIER',
    x: 2450,
    y: 22,
    z: 1900,
    headingDeg: 0,
    elevation: 22
  },
  mountainStrip: {
    id: 'mountainStrip',
    name: 'North Peak Bush Strip',
    shortCode: 'MTN STRIP',
    x: 0,
    y: 920,
    z: 8180,
    headingDeg: 0,
    elevation: 920
  },
  highCruise: {
    id: 'highCruise',
    name: 'Archipelago Overflight (2,200m)',
    shortCode: 'CRUISE',
    x: -1400,
    y: 2200,
    z: -2800,
    headingDeg: 25,
    elevation: 2200
  }
};

export class AircraftSpec {
  constructor({
    id,
    category,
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
    pitchRate = 1.8,
    rollRate = 3.2,
    yawRate = 0.9,
    referenceSpeed = 140,
    cruiseSpeed = 160,
    gearHeight = 2.1,
    tailhook = false
  }) {
    this.id = id;
    this.category = category;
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
    this.cruiseSpeed = cruiseSpeed;
    this.gearHeight = gearHeight;
    this.tailhook = tailhook;
  }
}

export const AircraftPresets = {
  BushProp: new AircraftSpec({
    id: 'BushProp',
    category: 'STOL Bush & Aerobatic',
    name: 'Backcountry STOL Turboprop',
    description: 'High-lift wings and oversized bush tires for ultra-short takeoffs, beach/mountain landings, and crisp low-speed airshow aerobatics.',
    massKg: 1450.0,
    wingAreaM2: 19.8,
    maxThrustNewtons: 11800.0,
    baseDragCoeff: 0.028,
    inducedDragFactor: 0.038,
    liftSlope: 5.3,
    stallAngleDeg: 19.0,
    altitudePowerDrop: 1.05,
    pitchRate: 2.35,
    rollRate: 3.45,
    yawRate: 1.25,
    referenceSpeed: 55,
    cruiseSpeed: 82,
    gearHeight: 2.0,
    tailhook: false
  }),

  VintageProp: new AircraftSpec({
    id: 'VintageProp',
    category: 'Classic Piston Warbird',
    name: '1944 Prop Interceptor',
    description: 'Elliptical wing planform with smooth energy retention for graceful loops, barrel rolls, and classic taildragger runway touch-and-goes.',
    massKg: 3200.0,
    wingAreaM2: 22.5,
    maxThrustNewtons: 18500.0,
    baseDragCoeff: 0.024,
    inducedDragFactor: 0.045,
    liftSlope: 4.8,
    stallAngleDeg: 16.0,
    altitudePowerDrop: 1.25,
    pitchRate: 2.10,
    rollRate: 3.05,
    yawRate: 1.05,
    referenceSpeed: 105,
    cruiseSpeed: 138,
    gearHeight: 2.1,
    tailhook: true
  }),

  ModernJet: new AircraftSpec({
    id: 'ModernJet',
    category: 'Supersonic Naval Jet',
    name: 'Twin-Engine Carrier Jet',
    description: 'Twin afterburners for vertical stratospheric climbs, supersonic low passes, and tailhook arrested landings on the offshore carrier.',
    massKg: 19700.0,
    wingAreaM2: 62.0,
    maxThrustNewtons: 240000.0,
    baseDragCoeff: 0.020,
    inducedDragFactor: 0.055,
    liftSlope: 4.2,
    stallAngleDeg: 22.0,
    altitudePowerDrop: 0.70,
    pitchRate: 1.90,
    rollRate: 3.70,
    yawRate: 0.88,
    referenceSpeed: 185,
    cruiseSpeed: 225,
    gearHeight: 2.3,
    tailhook: true
  }),

  DeltaInterceptor: new AircraftSpec({
    id: 'DeltaInterceptor',
    category: 'Experimental High-AoA',
    name: 'X-29 Canard Delta',
    description: 'Forward-swept composite demonstrator with 25° post-stall authority, rapid roll rate, and high thrust-to-weight airshow agility.',
    massKg: 11200.0,
    wingAreaM2: 46.0,
    maxThrustNewtons: 158000.0,
    baseDragCoeff: 0.019,
    inducedDragFactor: 0.062,
    liftSlope: 4.4,
    stallAngleDeg: 25.0,
    altitudePowerDrop: 0.65,
    pitchRate: 2.40,
    rollRate: 4.30,
    yawRate: 0.95,
    referenceSpeed: 170,
    cruiseSpeed: 215,
    gearHeight: 2.2,
    tailhook: true
  }),

  Sailplane: new AircraftSpec({
    id: 'Sailplane',
    category: 'Ridge & Thermal Soaring',
    name: 'ASW-28 Touring Sailplane',
    description: 'Ultra-clean 26:1 glide ratio high-aspect wing with foldable electric sustain motor. Cut throttle and ride mountain ridge updrafts.',
    massKg: 540.0,
    wingAreaM2: 18.5,
    maxThrustNewtons: 2600.0,
    baseDragCoeff: 0.0095,
    inducedDragFactor: 0.018,
    liftSlope: 5.9,
    stallAngleDeg: 15.5,
    altitudePowerDrop: 0.90,
    pitchRate: 1.75,
    rollRate: 2.35,
    yawRate: 1.10,
    referenceSpeed: 38,
    cruiseSpeed: 54,
    gearHeight: 1.6,
    tailhook: false
  })
};

export function createDefaultSandboxEnv() {
  return {
    gravityScale: 1.0,
    thrustScale: 1.0,
    densityScale: 1.0,
    windSpeed: 4.0,       // m/s
    windDirDeg: 180,      // blowing from North (+Z) to South (-Z) -> headwind on RWY 36 (+Z)!
    thermalsEnabled: true,
    turbulence: 0.12,
    crashBounce: true     // Invincible sandbox bounce/recovery ON by default
  };
}

/**
 * Checks whether (x, z) is over the offshore aircraft carrier flight deck.
 */
export function sampleCarrierDeck(x, z) {
  const c = SANDBOX_LOCATIONS.carrier;
  const dx = x - c.x;
  const dz = z - c.z;
  // Carrier flight deck is 84m wide x 330m long aligned along Z
  if (Math.abs(dx) <= 42 && Math.abs(dz) <= 165) {
    // Exclude starboard control island superstructure footprint (x in [-42..-26], z in [-35..45])
    return { onDeck: true, height: c.elevation, inArrestZone: dz >= -145 && dz <= -15 };
  }
  return { onDeck: false, height: -999, inArrestZone: false };
}

// Runway ends with an approach over them: dir is the side of the threshold the approach comes from.
// The mountain strip is one-way (land northbound): its north end runs into the mountain.
const APPROACH_CORRIDORS = [
  { x: 0, thresholdZ: -880, dir: -1, elevation: 28 },
  { x: 0, thresholdZ: 880, dir: 1, elevation: 28 },
  { x: 0, thresholdZ: 8010, dir: -1, elevation: 920 }
];

/**
 * Deterministic procedural island archipelago terrain height function (in meters above sea level 0).
 */
export function sampleTerrainHeight(x, z) {
  const rCenter = Math.hypot(x, z);
  let h = -35;

  // 1. Main Emerald Bay Airbase Island near (0, 0) with wide flat 1,800m airfield valley along Z
  const island0 = Math.max(0, 1.0 - (rCenter / 2850));
  if (island0 > 0) {
    const ridge = Math.sin(x * 0.0019) * Math.cos(z * 0.0017) * 250 +
                  Math.sin(x * 0.0047 + 1.2) * Math.sin(z * 0.0041) * 90;
    let mainH = Math.pow(island0, 1.45) * (340 + ridge);
    const rx = Math.abs(x) / 560;
    const rz = Math.abs(z) / 1320;
    const runwayBlend = Math.max(0, Math.min(1, (1.0 - Math.max(rx, rz)) * 3.0));
    mainH = mainH * (1 - runwayBlend) + 28 * runwayBlend;
    h = Math.max(h, mainH);
  }

  // 2. Surrounding volcanic & mountain islands ring
  const islands = [
    { cx: 4800, cz: 3800, rad: 3400, peak: 1450, phase: 0.5 },
    { cx: -5200, cz: 4200, rad: 3700, peak: 1720, phase: 1.9 },
    { cx: 5600, cz: -4900, rad: 3200, peak: 1280, phase: 3.1 },
    { cx: -4600, cz: -5300, rad: 3900, peak: 1890, phase: 4.4 },
    { cx: 0, cz: 8600, rad: 4300, peak: 2150, phase: 2.6 },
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
      let elev = Math.pow(t, 1.65) * isl.peak * (0.78 + detail);

      // Wide flat high-altitude Mountain Bush Strip valley on North Peak Island (cx=0, cz=8600)
      if (i === 4) {
        const mx = Math.abs(x) / 480;
        const mz = Math.abs(z - 8450) / 860;
        const stripBlend = Math.max(0, Math.min(1, (1.0 - Math.max(mx, mz)) * 3.0));
        if (stripBlend > 0) {
          elev = elev * (1 - stripBlend) + 920 * stripBlend;
        }
      }

      if (elev > h) h = elev;
    }
  }

  // 3. Approach corridors: off each runway end the ground stays under a 1.7 deg slope, well below the
  //    3-3.5 deg glidepath. The airfield flattening stopped at the thresholds, so ridges rose straight
  //    off both ends of the main runway and a normal approach flew into them.
  for (let i = 0; i < APPROACH_CORRIDORS.length; i++) {
    const c = APPROACH_CORRIDORS[i];
    const dist = (z - c.thresholdZ) * c.dir;
    if (dist <= 0 || dist > 4500) continue;
    const lateral = Math.max(0, Math.min(1, (500 - Math.abs(x - c.x)) / 240));
    const fade = Math.max(0, Math.min(1, (4500 - dist) / 1000));
    const w = lateral * fade;
    const cap = c.elevation + dist * 0.03;
    if (w > 0 && h > cap) h -= w * (h - cap);
  }

  // 4. Keep open sea around the carrier and along its final-approach lane: without this, the
  //    neighbouring island's slope rises through the flight deck (the deck read as terrain and the
  //    arresting wires could never catch).
  const cv = SANDBOX_LOCATIONS.carrier;
  const cdx = (x - cv.x) / 190;
  const cdz = (z - cv.z) / (z < cv.z ? 1100 : 420);
  const cd = Math.hypot(cdx, cdz);
  if (cd < 2 && h > -24) {
    const t = cd <= 1 ? 1 : 1 - (cd - 1);
    const carve = t * t * (3 - 2 * t);
    h = h * (1 - carve) + -24 * carve;
  }

  return h;
}

/**
 * Returns surface elevation (ground, sea, or carrier flight deck) under (x, z).
 */
export function sampleSurfaceInfo(x, z) {
  const carrier = sampleCarrierDeck(x, z);
  const terrain = sampleTerrainHeight(x, z);
  if (carrier.onDeck && carrier.height >= terrain) {
    return {
      height: carrier.height,
      type: 'carrier',
      inArrestZone: carrier.inArrestZone,
      isRunway: true
    };
  }
  if (terrain > 0.2) {
    const onMainRunway = Math.abs(x) < 55 && Math.abs(z) < 880 && Math.abs(terrain - 28) < 2.5;
    const onMtnStrip = Math.abs(x) < 48 && Math.abs(z - 8450) < 440 && Math.abs(terrain - 920) < 4.0;
    return {
      height: terrain,
      type: (onMainRunway || onMtnStrip) ? 'runway' : 'terrain',
      inArrestZone: false,
      isRunway: onMainRunway || onMtnStrip
    };
  }
  return { height: 0, type: 'water', inArrestZone: false, isRunway: false };
}

/**
 * Computes wind + ridge thermal updraft velocity vector at (x, y, z)
 */
export function sampleAtmosphereWind(pos, env, timeSec = 0) {
  const rad = (env.windDirDeg || 0) * (Math.PI / 180);
  let wx = Math.sin(rad) * (env.windSpeed || 0);
  let wz = Math.cos(rad) * (env.windSpeed || 0);
  let wy = 0;

  // Ridge lift & solar thermal updrafts over warm island slopes
  if (env.thermalsEnabled) {
    const ground = sampleTerrainHeight(pos.x, pos.z);
    const agl = pos.y - Math.max(0, ground);
    if (ground > 140 && agl > 15 && agl < 1600) {
      const thermalColumn = 0.5 + 0.5 * Math.sin(pos.x * 0.0018 + 0.4) * Math.cos(pos.z * 0.0018 - 0.3);
      const altDecay = 1.0 - agl / 1600;
      wy += thermalColumn * altDecay * (3.2 + Math.min(6, ground * 0.0035));
    }
  }

  // Gentle turbulence gusts
  if (env.turbulence > 0.01) {
    const g = env.turbulence * 4.5;
    wx += Math.sin(timeSec * 1.9 + pos.x * 0.01) * g;
    wy += Math.cos(timeSec * 2.5 + pos.z * 0.01) * g * 0.65;
    wz += Math.sin(timeSec * 1.6 - pos.y * 0.02) * g;
  }

  return { x: wx, y: wy, z: wz };
}

export class FlightPhysicsBody {
  constructor(spec, startPos, startVelocity, startOrientation = Quat.identity()) {
    this.spec = spec;
    this.position = Vec3.clone(startPos);
    this.velocity = Vec3.clone(startVelocity);
    this.orientation = Quat.normalize(startOrientation);

    this.angularRates = { pitch: 0, roll: 0, yaw: 0 };

    // Flight configuration states
    this.gearDown = true;
    this.flaps01 = 0.0;     // 0 = clean, 0.5 = takeoff, 1.0 = landing flaps
    this.brakes01 = 0.0;    // airbrake in flight + wheel brake on ground
    this.onGround = false;
    this.airTime = 0;       // seconds since the wheels last touched anything
    this.trimAoaRad = null; // hands-off pitch trim (see stepSandbox)
    this.surfaceType = 'air';

    this.telemetry = {
      speed: Vec3.length(startVelocity),
      airspeed: Vec3.length(startVelocity),
      altitude: Math.max(0, startPos.y),
      agl: Math.max(0, startPos.y),
      airDensity: SEA_LEVEL_AIR_DENSITY,
      aoaRad: 0,
      aoaDeg: 0,
      isStalling: false,
      liftNewtons: 0,
      dragNewtons: 0,
      thrustNewtons: 0,
      gLoad: 1.0,
      mach: 0,
      updraftMs: 0,
      onGround: false,
      surfaceType: 'air'
    };
  }

  /**
   * Advances orientation from pilot inputs [-1..1] and runs one 60 Hz sandbox physics step.
   */
  stepSandbox(fixedDt, throttle01, pitchInput, rollInput, yawInput, env, timeSec = 0, eventCallbacks = null) {
    const wind = sampleAtmosphereWind(this.position, env, timeSec);
    const relAirVel = Vec3.sub(this.velocity, wind);
    const airspeed = Vec3.length(relAirVel);

    // Control authority scales smoothly with airspeed (plus propwash on ground so rudder/elevator work during takeoff roll)
    const propWash = throttle01 * 18;
    const effSpeed = airspeed + propWash;
    const speedRatio = effSpeed / Math.max(32, this.spec.referenceSpeed);
    const authority = Math.max(0.18, Math.min(1.22, 1.0 - Math.exp(-speedRatio * 1.95)));

    const response = Math.min(1, fixedDt * 10.0);
    const effRollInput = this.onGround ? rollInput * 0.15 : rollInput;
    const effYawInput = this.onGround ? yawInput * 1.55 : yawInput; // nosewheel steering on runway!

    this.angularRates.pitch += (pitchInput * this.spec.pitchRate * authority - this.angularRates.pitch) * response;
    this.angularRates.roll += (effRollInput * this.spec.rollRate * authority - this.angularRates.roll) * response;
    this.angularRates.yaw += (effYawInput * this.spec.yawRate * Math.max(0.55, authority) - this.angularRates.yaw) * response;

    let targetOrientation = this.orientation;
    if (Math.abs(this.angularRates.pitch) > 1e-5) {
      // Limit nose-down pitch while wheels are resting on runway
      const allowedPitch = (this.onGround && this.angularRates.pitch < 0 && this.getForward().y <= 0.01)
        ? 0
        : this.angularRates.pitch;
      const dqPitch = Quat.fromAxisAngle({ x: 1, y: 0, z: 0 }, -allowedPitch * fixedDt);
      targetOrientation = Quat.multiply(targetOrientation, dqPitch);
    }
    if (Math.abs(this.angularRates.roll) > 1e-5) {
      const dqRoll = Quat.fromAxisAngle({ x: 0, y: 0, z: 1 }, this.angularRates.roll * fixedDt);
      targetOrientation = Quat.multiply(targetOrientation, dqRoll);
    }
    if (Math.abs(this.angularRates.yaw) > 1e-5) {
      const dqYaw = Quat.fromAxisAngle({ x: 0, y: 1, z: 0 }, -this.angularRates.yaw * fixedDt);
      targetOrientation = Quat.multiply(targetOrientation, dqYaw);
    }

    // Gentle aerodynamic pitch stability with the stick neutral: hold the angle of attack the pilot
    // released the stick at (capped to a gentle cruise value), so hands-off flight neither pitches
    // up into a climb nor tucks under. placeOnFinal() presets trimAoaRad for a trimmed approach.
    if (!this.onGround && airspeed > 22 && Math.abs(pitchInput) < 0.07) {
      const airDir = Vec3.scale(relAirVel, 1 / airspeed);
      const fwd = Quat.transformVec3({ x: 0, y: 0, z: 1 }, targetOrientation);
      const up = Quat.transformVec3({ x: 0, y: 1, z: 0 }, targetOrientation);
      const aoa = Math.atan2(-Vec3.dot(airDir, up), Vec3.dot(airDir, fwd));
      if (this.trimAoaRad === null) {
        const maxTrim = Math.min(6 * Math.PI / 180, this.spec.stallAngleRad * 0.6);
        this.trimAoaRad = Math.max(-Math.PI / 180, Math.min(maxTrim, aoa));
      }
      // A positive rotation about the body x axis lowers the nose.
      const trimPitch = Quat.fromAxisAngle({ x: 1, y: 0, z: 0 }, (aoa - this.trimAoaRad) * 0.7 * fixedDt);
      targetOrientation = Quat.multiply(targetOrientation, trimPitch);
    } else {
      this.trimAoaRad = null;
    }

    const prevOnGround = this.onGround;
    const prevVerticalSpeed = this.velocity.y;

    this.stepPhysics(fixedDt, throttle01, targetOrientation, env, wind);

    // Ground, Runway, Carrier & Water Contact Resolution
    this.resolveSurfaceContact(fixedDt, throttle01, prevOnGround, prevVerticalSpeed, env, eventCallbacks);
  }

  /**
   * Core Quaternion Aerodynamics Solver (backward-compatible with original StepPhysics signature)
   */
  stepPhysics(fixedDt, throttle01, targetRotation, env = null, precomputedWind = null) {
    this.orientation = Quat.normalize(targetRotation);

    const gScale = env ? env.gravityScale : 1.0;
    const tScale = env ? env.thrustScale : 1.0;
    const dScale = env ? env.densityScale : 1.0;
    const wind = precomputedWind || { x: 0, y: 0, z: 0 };

    const forward = Quat.transformVec3({ x: 0, y: 0, z: 1 }, this.orientation);
    const up = Quat.transformVec3({ x: 0, y: 1, z: 0 }, this.orientation);

    const relAirVel = Vec3.sub(this.velocity, wind);
    const airspeed = Vec3.length(relAirVel);
    const velocityDir = airspeed > 0.01
      ? Vec3.scale(relAirVel, 1.0 / airspeed)
      : forward;

    // 1. AIR DENSITY (Altitude Effects)
    const altitude = Math.max(0.0, this.position.y);
    const airDensity = SEA_LEVEL_AIR_DENSITY * dScale * Math.exp(-altitude / SCALE_HEIGHT_METERS);
    const densityRatio = airDensity / SEA_LEVEL_AIR_DENSITY;

    // 2. ANGLE OF ATTACK (AoA) — Flaps add effective camber (+3.8 deg zero-lift shift)
    const forwardDot = Vec3.dot(velocityDir, forward);
    const upDot = Vec3.dot(velocityDir, up);
    const rawAoaRad = Math.atan2(-upDot, forwardDot);
    const effectiveAoaRad = rawAoaRad + (this.flaps01 * 4.2 * Math.PI / 180.0);

    // 3. LIFT & STALL
    const liftCoeff = this.computeLiftCoefficient(effectiveAoaRad);
    const dynamicPressure = 0.5 * airDensity * airspeed * airspeed;
    const flapLiftBoost = 1.0 + this.flaps01 * 0.24;
    const liftMagnitude = (airspeed < 0.5) ? 0 : dynamicPressure * this.spec.wingAreaM2 * liftCoeff * flapLiftBoost;

    let liftDir = Vec3.normalize(Vec3.cross(Vec3.cross(velocityDir, up), velocityDir));
    if (Number.isNaN(liftDir.x)) {
      liftDir = up;
    }
    const liftForce = Vec3.scale(liftDir, liftMagnitude);

    // 4. ENERGY MANAGEMENT (Base Drag + Flaps + Gear + Airbrake + Induced Drag)
    const gearDrag = this.gearDown ? 0.012 : 0.0;
    const flapDrag = this.flaps01 * 0.026;
    const airbrakeDrag = (!this.onGround ? this.brakes01 * 0.065 : 0.0);
    const totalDragCoeff =
      this.spec.baseDragCoeff +
      gearDrag +
      flapDrag +
      airbrakeDrag +
      (this.spec.inducedDragFactor * liftCoeff * liftCoeff);
    const dragMagnitude = dynamicPressure * this.spec.wingAreaM2 * totalDragCoeff;
    const dragForce = Vec3.scale(velocityDir, -dragMagnitude);

    // 5. THRUST & GRAVITY
    const clampedThrottle = Math.max(0.0, Math.min(1.0, throttle01));
    const altitudeThrustFactor = Math.pow(Math.max(0.01, densityRatio), this.spec.altitudePowerDrop);
    const thrustMagnitude = clampedThrottle * this.spec.maxThrustNewtons * tScale * altitudeThrustFactor;
    const thrustForce = Vec3.scale(forward, thrustMagnitude);

    const gravity = BASE_GRAVITY * gScale;
    const gravityForce = { x: 0.0, y: -this.spec.massKg * gravity, z: 0.0 };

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

    // Update Live Telemetry
    const nonGravityAccelUp = Vec3.dot(
      Vec3.scale({
        x: liftForce.x + dragForce.x + thrustForce.x,
        y: liftForce.y + dragForce.y + thrustForce.y,
        z: liftForce.z + dragForce.z + thrustForce.z
      }, invMass),
      up
    );
    const speedOfSound = Math.max(295, 340.3 - 0.004 * Math.min(11000, altitude));
    const groundSpeed = Vec3.length(this.velocity);

    this.telemetry.speed = groundSpeed;
    this.telemetry.airspeed = airspeed;
    this.telemetry.altitude = Math.max(0, this.position.y);
    this.telemetry.airDensity = airDensity;
    this.telemetry.aoaRad = rawAoaRad;
    this.telemetry.aoaDeg = rawAoaRad * (180 / Math.PI);
    this.telemetry.isStalling = !this.onGround && Math.abs(rawAoaRad) > this.spec.stallAngleRad && airspeed > 16;
    this.telemetry.liftNewtons = liftMagnitude;
    this.telemetry.dragNewtons = dragMagnitude;
    this.telemetry.thrustNewtons = thrustMagnitude;
    this.telemetry.gLoad = this.onGround ? 1.0 : (nonGravityAccelUp / BASE_GRAVITY);
    this.telemetry.mach = airspeed / speedOfSound;
    this.telemetry.updraftMs = wind.y;
  }

  resolveSurfaceContact(fixedDt, throttle01, prevOnGround, prevVerticalSpeed, env, eventCallbacks) {
    const surf = sampleSurfaceInfo(this.position.x, this.position.z);
    const clearance = this.gearDown ? this.spec.gearHeight : 0.95;
    const minY = surf.height + clearance;

    this.telemetry.agl = Math.max(0, this.position.y - minY);

    if (this.position.y <= minY) {
      const fwd = this.getForward();
      const horizontalFwd = Vec3.normalizeSafe({ x: fwd.x, y: 0, z: fwd.z }, { x: 0, y: 0, z: 1 });
      const impactRate = -prevVerticalSpeed;

      // Water surface or high-speed hard impact check
      if (surf.type === 'water') {
        if (env && env.crashBounce) {
          // Skim / hydroplane bounce in sandbox mode so player stays flying!
          this.position.y = minY + 1.5;
          this.velocity.y = Math.max(12, Math.abs(this.velocity.y) * 0.45);
          this.orientation = Quat.slerp(this.orientation, Quat.lookRotation({ x: horizontalFwd.x, y: 0.14, z: horizontalFwd.z }), 0.65);
          if (eventCallbacks && eventCallbacks.onWaterBounce) eventCallbacks.onWaterBounce();
        } else {
          const speedKnots = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) * 1.94384;
          const severity = classifyCrashSeverity(impactRate, 'water');
          this.position.y = minY;
          this.velocity.x = 0;
          this.velocity.y = 0;
          this.velocity.z = 0;
          this.onGround = true;
          this.surfaceType = 'water';
          if (eventCallbacks && eventCallbacks.onCrash) {
            eventCallbacks.onCrash('WATER IMPACT', {
              reason: 'WATER IMPACT',
              severity,
              impactRate,
              speedKnots,
              surfaceType: 'water',
              gearDown: this.gearDown,
              position: { x: this.position.x, y: this.position.y, z: this.position.z }
            });
          }
        }
        return;
      }

      // Hard terrain impact (> 16 m/s descent without crashBounce)
      if (!prevOnGround && impactRate > 16 && env && !env.crashBounce) {
        const speedKnots = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) * 1.94384;
        const severity = classifyCrashSeverity(impactRate, surf.type);
        this.position.y = minY;
        this.velocity.x = 0;
        this.velocity.y = 0;
        this.velocity.z = 0;
        this.onGround = true;
        this.surfaceType = surf.type;
        if (eventCallbacks && eventCallbacks.onCrash) {
          eventCallbacks.onCrash('HARD TERRAIN IMPACT', {
            reason: 'HARD TERRAIN IMPACT',
            severity,
            impactRate,
            speedKnots,
            surfaceType: surf.type,
            gearDown: this.gearDown,
            position: { x: this.position.x, y: this.position.y, z: this.position.z }
          });
        }
        return;
      }

      // Settle onto landing gear / belly
      this.position.y = minY;
      if (this.velocity.y < 0) {
        this.velocity.y = 0;
      }
      this.onGround = true;
      this.surfaceType = surf.type;

      // Level out bank angle smoothly onto main landing gear wheels, allow gentle nose-up pitch for rotation
      const clampedPitchY = Math.max(-0.02, Math.min(0.32, fwd.y));
      const rolloutDir = Vec3.normalizeSafe({ x: horizontalFwd.x, y: clampedPitchY, z: horizontalFwd.z });
      this.orientation = Quat.slerp(this.orientation, Quat.lookRotation(rolloutDir, { x: 0, y: 1, z: 0 }), Math.min(1, fixedDt * 12));

      // Align ground roll velocity with nosewheel direction (eliminate lateral tire skid)
      const groundHorizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      const forwardSign = (this.velocity.x * horizontalFwd.x + this.velocity.z * horizontalFwd.z) >= 0 ? 1 : 0;

      // Rolling resistance + wheel braking + carrier arresting wire
      const surfaceFriction = surf.isRunway ? 0.25 : 1.45; // grass/dirt slows faster than paved asphalt
      const brakeDecel = (this.brakes01 * 14.5) + (!this.gearDown ? 18.0 : 0);
      const arrestDecel = (surf.type === 'carrier' && surf.inArrestZone && this.spec.tailhook && throttle01 < 0.55) ? 46.0 : 0;
      const idleRollDecel = throttle01 < 0.05 ? 1.8 : 0.3;

      const newGroundSpeed = Math.max(0, groundHorizSpeed * forwardSign - (surfaceFriction + brakeDecel + arrestDecel + idleRollDecel) * fixedDt);
      this.velocity.x = horizontalFwd.x * newGroundSpeed;
      this.velocity.z = horizontalFwd.z * newGroundSpeed;

      // Fire touchdown event when transitioning from airborne -> wheels on ground
      // (a feather-light touchdown after real flight counts too, not just a firm thump)
      if (!prevOnGround && (impactRate > 0.35 || this.airTime > 1.0) && eventCallbacks && eventCallbacks.onTouchdown) {
        eventCallbacks.onTouchdown({
          airTime: this.airTime,
          verticalSpeed: prevVerticalSpeed,
          surfaceType: surf.type,
          arrested: arrestDecel > 0,
          gearDown: this.gearDown,
          speedKnots: newGroundSpeed * 1.94384
        });
      }
      this.airTime = 0;
    } else {
      this.onGround = false;
      this.airTime += fixedDt;
      this.surfaceType = 'air';
    }

    this.telemetry.onGround = this.onGround;
    this.telemetry.surfaceType = this.surfaceType;
    this.telemetry.speed = Vec3.length(this.velocity);
  }

  computeLiftCoefficient(aoaRad) {
    const absAoa = Math.abs(aoaRad);
    const sign = Math.sign(aoaRad);

    if (absAoa <= this.spec.stallAngleRad) {
      return this.spec.liftSlope * aoaRad;
    }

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
    return Quat.transformVec3({ x: -1, y: 0, z: 0 }, this.orientation);
  }
}

export function classifyCrashSeverity(impactRate, surfaceType) {
  const rate = Math.max(0, Number(impactRate) || 0);
  if (surfaceType === 'water') {
    return rate > 22 ? 'SEVERE' : 'MAJOR';
  }
  if (rate > 28) return 'SEVERE';
  if (rate > 20) return 'MAJOR';
  return 'HARD';
}

