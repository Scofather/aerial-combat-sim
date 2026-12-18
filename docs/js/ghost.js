/**
 * Ghost replays: record the player's path at a fixed rate and play the best one back.
 *
 * A ghost is { v, specId, hz, frames }, where each frame is
 * [x, y, z, qx, qy, qz, qw, gear] and frame i is at time i / hz from the start of the run.
 * Positions are kept to 0.1 m and the rotation to 3 decimals so a two-minute run stays
 * around 60 KB of JSON in localStorage.
 */

export const GHOST_HZ = 10;
export const GHOST_MAX_SECONDS = 360;
const GHOST_KEY = 'archipelagoFlightSandbox.ghosts.v1';

const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

export class GhostRecorder {
  constructor(specId, hz = GHOST_HZ) {
    this.specId = specId;
    this.hz = hz;
    this.frames = [];
  }

  /** Records `body` at run time `t` (seconds), filling every frame slot up to t. */
  sample(t, body) {
    const want = Math.min(Math.floor(t * this.hz), GHOST_MAX_SECONDS * this.hz);
    if (want < this.frames.length) return;
    const p = body.position;
    const q = body.orientation;
    const frame = [r1(p.x), r1(p.y), r1(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), body.gearDown ? 1 : 0];
    while (this.frames.length <= want) this.frames.push(frame);
  }

  finish() {
    return { v: 1, specId: this.specId, hz: this.hz, frames: this.frames.slice() };
  }
}

/** Length of a ghost in seconds. */
export function ghostDuration(ghost) {
  return ghost && ghost.frames.length > 1 ? (ghost.frames.length - 1) / ghost.hz : 0;
}

/**
 * Pose of `ghost` at run time `t`: { position, orientation, gearDown }, interpolated between
 * frames. Null before the start or after the end.
 */
export function sampleGhost(ghost, t) {
  if (!ghost || !ghost.frames.length || t < 0) return null;
  const f = t * ghost.hz;
  const last = ghost.frames.length - 1;
  if (f > last) return null;
  const i = Math.min(Math.floor(f), last);
  const a = ghost.frames[i];
  const b = ghost.frames[Math.min(i + 1, last)];
  const k = f - i;
  const lerp = (j) => a[j] + (b[j] - a[j]) * k;
  // Nlerp along the short way round.
  const sign = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;
  const qx = a[3] + (b[3] * sign - a[3]) * k;
  const qy = a[4] + (b[4] * sign - a[4]) * k;
  const qz = a[5] + (b[5] * sign - a[5]) * k;
  const qw = a[6] + (b[6] * sign - a[6]) * k;
  const len = Math.hypot(qx, qy, qz, qw) || 1;
  return {
    position: { x: lerp(0), y: lerp(1), z: lerp(2) },
    orientation: { x: qx / len, y: qy / len, z: qz / len, w: qw / len },
    gearDown: (k < 0.5 ? a[7] : b[7]) === 1
  };
}

function isGhost(g) {
  return g && g.v === 1 && typeof g.specId === 'string' && g.hz > 0 && Array.isArray(g.frames) &&
    g.frames.every((f) => Array.isArray(f) && f.length === 8 && f.every(Number.isFinite));
}

/** Best ghosts by key ('ring:<specId>' or 'challenge:<id>'), kept in `storage`. */
export class GhostStore {
  constructor(storage) {
    this.storage = storage;
    this.data = {};
    try {
      const raw = storage && storage.getItem(GHOST_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === 'object') {
        for (const [k, g] of Object.entries(parsed)) if (isGhost(g)) this.data[k] = g;
      }
    } catch (_) { /* unreadable: start empty */ }
  }

  get(key) {
    return this.data[key] ?? null;
  }

  /** Saves `ghost` under `key`. Returns false if storage refused it (quota or private mode). */
  put(key, ghost) {
    if (!isGhost(ghost) || ghost.frames.length < 2) return false;
    const prev = this.data[key];
    this.data[key] = ghost;
    try {
      if (this.storage) this.storage.setItem(GHOST_KEY, JSON.stringify(this.data));
      return true;
    } catch (_) {
      if (prev) this.data[key] = prev; else delete this.data[key];
      return false;
    }
  }
}
