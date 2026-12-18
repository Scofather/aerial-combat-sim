// Landing scores and timed Sky Ring runs. Pure logic with no DOM or renderer access, so it runs
// under plain Node for tests; game.js feeds it touchdown data and ring passes.

// Strips the game knows how to score. Runways lie along Z; landing direction is taken from velocity.
export const LANDING_STRIPS = {
  mainRunway:    { name: 'EMERALD BAY RWY 36', centerX: 0,    zMin: -880,   zMax: 880,  halfWidth: 55 },
  mountainStrip: { name: 'NORTH PEAK STRIP',   centerX: 0,    zMin: 8010,   zMax: 8890, halfWidth: 48 },
  carrier:       { name: 'CVN-78 FLIGHT DECK', centerX: 2450, zMin: 1735,   zMax: 2065, halfWidth: 42 }
};

// 1 at or inside `best`, 0 at or beyond `worst`, linear between. Works for either direction.
const ramp = (value, best, worst) => {
  const t = (value - best) / (worst - best);
  return Math.max(0, Math.min(1, 1 - t));
};

const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

/**
 * Level-flight stall speed (m/s) for `spec` at `flaps01` and `airDensity`, using the same lift model
 * as FlightPhysicsBody: CLmax = liftSlope x stallAngle, x (1 + 0.24 x flaps), plus the flaps' 4.2 deg camber.
 */
export function stallSpeed(spec, flaps01 = 0, airDensity = 1.225) {
  const stallAoa = spec.stallAngleDeg * Math.PI / 180;
  const clMax = spec.liftSlope * stallAoa * (1 + flaps01 * 0.24);
  return Math.sqrt((2 * spec.massKg * 9.81) / (airDensity * spec.wingAreaM2 * clMax));
}

export function gradeFor(total) {
  if (total >= 90) return 'GREASER';
  if (total >= 75) return 'GREAT';
  if (total >= 55) return 'GOOD';
  if (total >= 30) return 'FIRM';
  return 'ROUGH';
}

/** Which scorable strip, if any, a touchdown at (x, z) on `surfaceType` belongs to. */
export function stripIdFor(surfaceType, x, z) {
  if (surfaceType === 'carrier') return 'carrier';
  if (surfaceType !== 'runway') return null;
  return Math.abs(z - 8450) < 600 ? 'mountainStrip' : 'mainRunway';
}

/**
 * Scores one touchdown out of 100.
 * td: { surfaceType, gearDown, arrested, verticalSpeed (m/s, negative = down),
 *       x, z, velocityZ (m/s), groundSpeed (m/s), stallSpeed (m/s, from stallSpeed()) }
 * Returns { scored: false, reason } for touchdowns that can't be scored, otherwise
 * { scored: true, stripId, stripName, total, grade, parts: [{ label, detail, points, max }] }.
 */
export function scoreLanding(td) {
  const stripId = stripIdFor(td.surfaceType, td.x, td.z);
  if (!stripId) return { scored: false, reason: td.surfaceType === 'water' ? 'WATER' : 'OFF-AIRPORT' };

  const strip = LANDING_STRIPS[stripId];
  const sink = Math.abs(td.verticalSpeed);
  const offset = td.x - strip.centerX;
  const northbound = td.velocityZ >= 0;
  const pastThreshold = northbound ? td.z - strip.zMin : strip.zMax - td.z;
  const speedRatio = td.groundSpeed / Math.max(1, td.stallSpeed);

  if (!td.gearDown) {
    return {
      scored: true, stripId, stripName: strip.name, total: 0, grade: 'BELLY LANDING',
      parts: [{ label: 'Landing gear', detail: 'UP', points: 0, max: 100 }]
    };
  }

  const parts = [];
  // Side as the pilot sees it: travelling +z, +x is on the left (the body's right axis is -x).
  const pilotRight = (td.velocityZ >= 0 ? -offset : offset) > 0;
  const side = Math.abs(offset) < 0.5 ? 'on centreline' : `${fmt1(Math.abs(offset))} m ${pilotRight ? 'right' : 'left'}`;
  const speedDetail = `${Math.round(td.groundSpeed * 1.94384)} kt (${speedRatio.toFixed(2)}× stall)`;

  if (stripId === 'carrier') {
    // Carrier landings are flown onto the deck: firm is normal, the wire is what counts.
    parts.push({ label: 'Arresting wire', detail: td.arrested ? 'TRAPPED' : 'BOLTER', points: td.arrested ? 35 : 0, max: 35 });
    parts.push({ label: 'Sink rate', detail: `${fmt1(sink)} m/s`, points: Math.round(30 * ramp(sink, 3.5, 7.5)), max: 30 });
    parts.push({ label: 'Centreline', detail: side, points: Math.round(25 * ramp(Math.abs(offset), 2, 20)), max: 25 });
    parts.push({ label: 'Speed', detail: speedDetail, points: Math.round(10 * speedScore(speedRatio)), max: 10 });
  } else {
    parts.push({ label: 'Sink rate', detail: `${fmt1(sink)} m/s`, points: Math.round(40 * ramp(sink, 0.8, 4.0)), max: 40 });
    parts.push({ label: 'Centreline', detail: side, points: Math.round(25 * ramp(Math.abs(offset), 2, strip.halfWidth * 0.8)), max: 25 });
    parts.push({ label: 'Touchdown zone', detail: zoneDetail(pastThreshold), points: Math.round(20 * zoneScore(pastThreshold)), max: 20 });
    parts.push({ label: 'Speed', detail: speedDetail, points: Math.round(15 * speedScore(speedRatio)), max: 15 });
  }

  const total = parts.reduce((s, p) => s + p.points, 0);
  return { scored: true, stripId, stripName: strip.name, total, grade: gradeFor(total), parts };
}

// Full marks 150-450 m past the threshold; short and long both lose points.
function zoneScore(d) {
  if (d < 0) return 0;
  if (d < 150) return d / 150;
  if (d <= 450) return 1;
  return ramp(d, 450, 900);
}

function zoneDetail(d) {
  if (d < 0) return `${Math.round(-d)} m SHORT`;
  return `${Math.round(d)} m past threshold`;
}

// Full marks at 1.1-1.5x stall speed: slow enough to stop, with a margin above the stall.
function speedScore(ratio) {
  if (ratio < 1.1) return ramp(ratio, 1.1, 0.9);
  if (ratio <= 1.5) return 1;
  return ramp(ratio, 1.5, 2.1);
}

/** m:ss.cc */
export function formatRunTime(sec) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest < 10 ? '0' : ''}${rest.toFixed(2)}`;
}

export function formatDelta(sec) {
  return `${sec < 0 ? '−' : '+'}${Math.abs(sec).toFixed(2)}`;
}

/**
 * A timed run through the Sky Ring gates, flown in order. The clock starts on gate 1 and stops
 * on the last gate. Times use the game's simulation clock, so pausing stops the run too.
 */
export class RingRun {
  constructor(gateCount) {
    this.gateCount = gateCount;
    this.reset();
  }

  reset() {
    this.running = false;
    this.startTime = 0;
    this.splits = [];      // seconds since start, one per gate passed
    this.tainted = false;  // Lab physics changed during the run: time stands but isn't a record
  }

  /** Index of the gate that counts next. */
  get nextGate() {
    return this.running ? this.splits.length : 0;
  }

  elapsed(now) {
    return this.running ? now - this.startTime : 0;
  }

  /**
   * Records passing `gateIndex` at time `now`. Returns null when the gate isn't the next one,
   * otherwise { gate, split, finished, total? }.
   */
  pass(gateIndex, now) {
    if (gateIndex !== this.nextGate) return null;
    if (!this.running) {
      this.running = true;
      this.startTime = now;
    }
    const split = now - this.startTime;
    this.splits.push(split);
    if (this.splits.length < this.gateCount) return { gate: gateIndex, split, finished: false };
    const result = { gate: gateIndex, split, finished: true, total: split, splits: this.splits.slice(), tainted: this.tainted };
    this.reset();
    return result;
  }
}

/**
 * Best landing scores per strip and best ring runs per aircraft, kept in `storage`
 * (window.localStorage in the game; any object with getItem/setItem in tests).
 */
export class Records {
  constructor(storage) {
    this.storage = storage;
    this.key = 'archipelagoFlightSandbox.records.v1';
    this.data = { landings: {}, ringRuns: {}, challenges: {} };
    try {
      const raw = storage && storage.getItem(this.key);
      if (raw) Object.assign(this.data, JSON.parse(raw));
      if (!this.data.challenges) this.data.challenges = {};
    } catch (_) { /* private mode or corrupt entry: start fresh */ }
  }

  save() {
    try { if (this.storage) this.storage.setItem(this.key, JSON.stringify(this.data)); } catch (_) { /* quota or private mode */ }
  }

  bestLanding(stripId) {
    return this.data.landings[stripId] ?? null;
  }

  /** Stores `total` if it beats the best for `stripId`; returns the previous best (or null). */
  submitLanding(stripId, total) {
    const prev = this.bestLanding(stripId);
    if (prev === null || total > prev) {
      this.data.landings[stripId] = total;
      this.save();
    }
    return prev;
  }

  bestRun(specId) {
    return this.data.ringRuns[specId] ?? null;
  }

  /** Stores the run if it beats the best for `specId`; returns the previous best run (or null). */
  submitRun(specId, total, splits) {
    const prev = this.bestRun(specId);
    if (prev === null || total < prev.total) {
      this.data.ringRuns[specId] = { total, splits };
      this.save();
    }
    return prev;
  }

  /** { stars, best } for challenge `id`, or null if never completed. */
  challenge(id) {
    return this.data.challenges[id] ?? null;
  }

  /**
   * Keeps the most stars and, separately, the best value (`better(value, best)` decides).
   * Returns the previous record (or null).
   */
  submitChallenge(id, stars, value, better) {
    const prev = this.challenge(id);
    const next = { stars: Math.max(stars, prev ? prev.stars : 0), best: prev ? prev.best : null };
    if (value !== null && value !== undefined && better(value, next.best)) next.best = value;
    this.data.challenges[id] = next;
    this.save();
    return prev;
  }
}
