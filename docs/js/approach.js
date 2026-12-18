// Landing aids: approach guidance (localizer + glideslope) and PAPI glideslope lights for every
// landing direction in the archipelago. Pure functions, no DOM: game.js feeds it the player's
// position and velocity, hud.js draws the result, the renderers draw the PAPI lights.

const DEG = Math.PI / 180;

/**
 * Every landing direction. `heading` is the unit direction of travel along the runway,
 * `threshold` where the paved surface starts, `aim` the touchdown aim point (also where the PAPI
 * sits), `glideDeg` the published glide angle. `papiSide` is the x offset sign that puts the PAPI
 * on the pilot's left (facing +z the pilot's left is +x).
 */
export const APPROACHES = [
  {
    id: 'rwy36', label: 'RWY 36', stripId: 'mainRunway',
    heading: { x: 0, z: 1 }, threshold: { x: 0, z: -880 }, aim: { x: 0, z: -580 },
    elevation: 28, halfWidth: 55, glideDeg: 3.0, papiSide: 1
  },
  {
    id: 'rwy18', label: 'RWY 18', stripId: 'mainRunway',
    heading: { x: 0, z: -1 }, threshold: { x: 0, z: 880 }, aim: { x: 0, z: 580 },
    elevation: 28, halfWidth: 55, glideDeg: 3.0, papiSide: -1
  },
  {
    // One-way strip: the north end runs into the mountain, so there is no southbound approach.
    id: 'mtn01', label: 'MTN STRIP', stripId: 'mountainStrip',
    heading: { x: 0, z: 1 }, threshold: { x: 0, z: 8010 }, aim: { x: 0, z: 8260 },
    elevation: 920, halfWidth: 48, glideDeg: 3.5, papiSide: 1
  },
  {
    // Aim at the middle of the arresting-wire zone (deck dz -145..-15).
    id: 'cvn', label: 'CVN-78', stripId: 'carrier',
    heading: { x: 0, z: 1 }, threshold: { x: 2450, z: 1735 }, aim: { x: 2450, z: 1820 },
    elevation: 22, halfWidth: 42, glideDeg: 3.5, papiSide: 1
  }
];

// The four PAPI light boxes switch from red to white at these offsets from the glide angle,
// innermost box first. Two white + two red = on the glideslope.
const PAPI_STEPS_DEG = [0.5, 0.17, -0.17, -0.5];

/** Lateral offset of the PAPI boxes from the runway centreline, innermost first (metres). */
function papiOffsets(approach) {
  const first = approach.halfWidth + 8;
  return [0, 1, 2, 3].map((i) => (first + i * 9) * approach.papiSide);
}

/**
 * World positions of one approach's four PAPI boxes. `heightAt(x, z)` gives ground height;
 * the boxes sit on whichever is higher, the ground or the field elevation (water around the carrier).
 */
export function papiUnits(approach, heightAt = () => -Infinity) {
  return papiOffsets(approach).map((dx, i) => {
    const x = approach.aim.x + dx;
    const z = approach.aim.z;
    return { x, y: Math.max(approach.elevation, heightAt(x, z)) + 1.2, z, step: PAPI_STEPS_DEG[i] };
  });
}

/** Elevation angle (deg) of `eye` seen from point `p`, plus the horizontal distance. */
function elevationFrom(p, eye) {
  const dist = Math.hypot(eye.x - p.x, eye.z - p.z);
  return { deg: Math.atan2(eye.y - p.y, Math.max(1, dist)) / DEG, dist };
}

/** Colour of each PAPI box as seen from `eye`: true = white (high), false = red (low). */
export function papiColors(approach, units, eye) {
  return units.map((u) => elevationFrom(u, eye).deg > approach.glideDeg + u.step);
}

/** White boxes seen from `eye`: 4 = well high, 2 = on slope, 0 = well low. */
export function papiWhiteCount(approach, eye) {
  const units = papiUnits(approach);
  return papiColors(approach, units, eye).filter(Boolean).length;
}

/**
 * Picks the approach the aircraft is flying, if any, and returns guidance for it:
 *  { approach, distanceM (to the aim point, horizontal), toThresholdM, locDeg (+ = aim point is
 *    right of the aircraft's track line, i.e. fly right), gsDeg (+ = above the glideslope),
 *    heightAboveFieldM, papiWhite }
 * Null when no approach is set up: behind the runway, too far, too high, or not heading for it.
 */
export function findApproach(position, velocity) {
  const groundSpeed = Math.hypot(velocity.x, velocity.z);
  let best = null;
  for (const a of APPROACHES) {
    const rx = position.x - a.aim.x;
    const rz = position.z - a.aim.z;
    // Distance before the aim point along the approach course (positive = on the approach side).
    const along = -(rx * a.heading.x + rz * a.heading.z);
    if (along < 120 || along > 14000) continue;
    // Pilot's-right axis when facing along the heading is (-hz, hx) in x/z ... facing +z, right is -x.
    const right = { x: -a.heading.z, z: a.heading.x };
    const cross = rx * -right.x + rz * -right.z; // + = aircraft is left of the centreline
    const locDeg = Math.atan2(cross, along) / DEG;
    if (Math.abs(locDeg) > 14) continue;
    const heightAboveField = position.y - a.elevation;
    if (heightAboveField < -5 || heightAboveField > 1500) continue;
    if (groundSpeed > 5) {
      const trackDot = (velocity.x * a.heading.x + velocity.z * a.heading.z) / groundSpeed;
      if (trackDot < Math.cos(50 * DEG)) continue;
    }
    const pathDeg = Math.atan2(heightAboveField, along) / DEG;
    const score = along + Math.abs(locDeg) * 400; // nearest, best-aligned approach wins
    if (!best || score < best.score) {
      best = {
        score,
        approach: a,
        distanceM: along,
        toThresholdM: along - Math.abs((a.aim.x - a.threshold.x) * a.heading.x + (a.aim.z - a.threshold.z) * a.heading.z),
        locDeg,
        gsDeg: pathDeg - a.glideDeg,
        heightAboveFieldM: heightAboveField,
        papiWhite: papiWhiteCount(a, position)
      };
    }
  }
  if (best) delete best.score;
  return best;
}

/** Target final-approach speed: 1.3 x stall speed (m/s), the middle of the landing score's band. */
export function approachSpeed(stallSpeedMs) {
  return stallSpeedMs * 1.3;
}

/**
 * Head- and crosswind components (m/s) of the steady wind `env` (windSpeed, windDirDeg) for travel
 * along unit `heading` {x, z}. headwind > 0 is on the nose; crossFromRight > 0 blows from the
 * pilot's right (facing +z the pilot's right is -x).
 */
export function windComponents(env, heading) {
  const rad = (env.windDirDeg || 0) * DEG;
  const wx = Math.sin(rad) * (env.windSpeed || 0);
  const wz = Math.cos(rad) * (env.windSpeed || 0);
  const right = { x: -heading.z, z: heading.x };
  return {
    headwind: -(wx * heading.x + wz * heading.z),
    crossFromRight: -(wx * right.x + wz * right.z)
  };
}
