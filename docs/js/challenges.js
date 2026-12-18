// Challenges: short goals with 1-3 stars, started from the Sandbox Lab. Pure definitions and
// star rules here; game.js places the aircraft, watches for the landing or ring run, and shows
// the result card.

/**
 * kind 'landing': start on a final approach (`approach` id from approach.js, `distance` metres
 *   before the aim point, on the glidepath unless `heightAboveField` is given); stars by landing score.
 * kind 'ringRun': start at the Sky Rings start line; stars by total time.
 */
export const CHALLENGES = [
  {
    id: 'greaser', title: 'Greaser', aircraft: 'VintageProp', kind: 'landing',
    brief: 'Grease the 1944 Prop onto RWY 36 from a 5 km final.',
    approach: 'rwy36', distance: 5000, stripId: 'mainRunway', stars: [55, 75, 90]
  },
  {
    id: 'mountainSpot', title: 'Mountain Spot', aircraft: 'BushProp', kind: 'landing',
    brief: 'Land the bush plane on the one-way mountain strip at 920 m.',
    approach: 'mtn01', distance: 3000, stripId: 'mountainStrip', stars: [55, 75, 90]
  },
  {
    id: 'carrierTrap', title: 'Carrier Trap', aircraft: 'ModernJet', kind: 'landing',
    brief: 'Catch an arresting wire on CVN-78. A bolter scores no stars.',
    approach: 'cvn', distance: 4000, stripId: 'carrier', requireTrap: true, stars: [55, 75, 90]
  },
  {
    id: 'deadStick', title: 'Dead Stick', aircraft: 'BushProp', kind: 'landing',
    brief: 'Engine out, 7 km from RWY 36 at 750 m. Glide it in.',
    approach: 'rwy36', distance: 7000, heightAboveField: 750, engineOut: true,
    stripId: 'mainRunway', stars: [30, 55, 75]
  },
  {
    // Course is 21.7 km gate to gate; the Delta cruises at 215 m/s (about 1:41).
    id: 'ringSprint', title: 'Ring Sprint', aircraft: 'DeltaInterceptor', kind: 'ringRun',
    brief: 'All 14 Sky Rings in the Delta. Under 2:15 for two stars, 1:45 for three.',
    starTimes: [Infinity, 135, 105]
  }
];

export function challengeById(id) {
  return CHALLENGES.find((c) => c.id === id) || null;
}

/** '★★☆' style string for 0-3 stars. */
export function starString(stars) {
  const n = Math.max(0, Math.min(3, stars | 0));
  return '★'.repeat(n) + '☆'.repeat(3 - n);
}

/**
 * Stars for a landing challenge from scoreLanding()'s result.
 * Returns { stars, value (landing total or null), reason (why no stars, or '') }.
 */
export function evaluateLanding(def, score) {
  if (!score || !score.scored) {
    return { stars: 0, value: null, reason: score && score.reason === 'WATER' ? 'DITCHED IN THE WATER' : 'LANDED OFF-AIRPORT' };
  }
  if (score.stripId !== def.stripId) return { stars: 0, value: score.total, reason: 'WRONG LANDING SITE' };
  if (score.grade === 'BELLY LANDING') return { stars: 0, value: 0, reason: 'GEAR UP' };
  if (def.requireTrap) {
    const wire = score.parts.find((p) => p.label === 'Arresting wire');
    if (!wire || wire.detail !== 'TRAPPED') return { stars: 0, value: score.total, reason: 'BOLTER — NO WIRE CAUGHT' };
  }
  const stars = def.stars.filter((t) => score.total >= t).length;
  return { stars, value: score.total, reason: stars === 0 ? `SCORE ${score.total} — ${def.stars[0]} NEEDED FOR A STAR` : '' };
}

/** Stars for a ring-run challenge from the run's total time (s). */
export function evaluateRun(def, totalSec) {
  const stars = def.starTimes.filter((t) => totalSec < t).length;
  return { stars, value: totalSec, reason: '' };
}

/** Is `value` better than `best` for this challenge (higher landing score, lower run time)? */
export function isBetter(def, value, best) {
  if (value === null || value === undefined) return false;
  if (best === null || best === undefined) return true;
  return def.kind === 'ringRun' ? value < best : value > best;
}
