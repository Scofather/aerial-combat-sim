// Gamepad support (browser Gamepad API, "standard" mapping: Xbox / PlayStation / most USB pads).
// readGamepad() is pure: it turns one pad snapshot into flight inputs and button presses, so it can
// be unit tested with plain objects.

export const GAMEPAD_DEADZONE = 0.12;

/**
 * Finer keyboard control: a held key's input starts at `start` and builds to full deflection at
 * `rate` per second (default 0.25 -> 1.0 in 0.6 s). A tap is a small nudge (for the flare), a long
 * hold still gives full rate. Release or reversal snaps back so the response never lags.
 *  current: last output, target: -1, 0 or +1 from the keys.
 */
export function rampKeyAxis(current, target, dt, { start = 0.25, rate = 1.25 } = {}) {
  if (target === 0) return 0;
  const sign = Math.sign(target);
  const mag = Math.sign(current) === sign ? Math.abs(current) : 0;
  const next = mag === 0 ? start : Math.min(1, mag + rate * dt);
  return sign * next;
}

// Standard-mapping button indices -> game actions fired on press.
export const GAMEPAD_BUTTON_ACTIONS = {
  1: 'flaps',        // B / Circle
  2: 'gear',         // X / Square
  3: 'camera',       // Y / Triangle
  4: 'smoke',        // LB / L1
  5: 'level',        // RB / R1
  8: 'lab',          // Back / View / Share
  9: 'pause',        // Start / Menu / Options
  10: 'hud',         // left stick click
  12: 'ringRun',     // d-pad up
  13: 'retryChallenge' // d-pad down
};
const BRAKE_BUTTON = 0;    // A / Cross (held)
const THROTTLE_UP = 7;     // RT / R2 (analog)
const THROTTLE_DOWN = 6;   // LT / L2 (analog)

/**
 * Deadzone, rescaled so the output still reaches 1, then an expo curve: `expo` 0 = linear,
 * 0.5 = half linear / half cubic (default), 0.8 = smooth. Small stick movements give fine control
 * (the flare); full deflection is always full rate.
 */
export function shapeAxis(v, deadzone = GAMEPAD_DEADZONE, expo = 0.5) {
  const a = Math.abs(v);
  if (!Number.isFinite(v) || a <= deadzone) return 0;
  const n = Math.min(1, (a - deadzone) / (1 - deadzone));
  return Math.sign(v) * ((1 - expo) * n + expo * n * n * n);
}

/** Stick response presets offered in the Lab's Controls panel. */
export const STICK_RESPONSES = { linear: 0, default: 0.5, smooth: 0.8 };

export const DEFAULT_CONTROLS = {
  invertPitch: false, gradualKeys: true, stickResponse: 'default', showGhost: true,
  tilt: false, stickSide: 'right', haptics: true
};
const CONTROLS_KEY = 'archipelagoFlightSandbox.controls.v1';

/** Control settings from `storage` (localStorage), falling back to defaults for anything missing or invalid. */
export function loadControls(storage) {
  const out = { ...DEFAULT_CONTROLS };
  try {
    const raw = storage && storage.getItem(CONTROLS_KEY);
    const saved = raw ? JSON.parse(raw) : {};
    if (typeof saved.invertPitch === 'boolean') out.invertPitch = saved.invertPitch;
    if (typeof saved.gradualKeys === 'boolean') out.gradualKeys = saved.gradualKeys;
    if (typeof saved.showGhost === 'boolean') out.showGhost = saved.showGhost;
    if (typeof saved.tilt === 'boolean') out.tilt = saved.tilt;
    if (typeof saved.haptics === 'boolean') out.haptics = saved.haptics;
    if (saved.stickSide === 'left' || saved.stickSide === 'right') out.stickSide = saved.stickSide;
    if (saved.stickResponse in STICK_RESPONSES) out.stickResponse = saved.stickResponse;
  } catch (_) { /* private mode or corrupt entry: defaults */ }
  return out;
}

export function saveControls(storage, controls) {
  try { if (storage) storage.setItem(CONTROLS_KEY, JSON.stringify(controls)); } catch (_) { /* quota or private mode */ }
}

function buttonValue(b) {
  if (!b) return 0;
  if (typeof b === 'number') return b;
  return typeof b.value === 'number' && b.value > 0 ? b.value : (b.pressed ? 1 : 0);
}

/**
 * Reads one Gamepad snapshot. `prevPressed` is the Set of button indices held on the last read
 * (pass the returned `pressed` back next time). Returns:
 *  { pitch, roll, yaw  (-1..1, same signs as the keyboard: pitch +1 = nose up),
 *    throttleRate (-1..1: RT minus LT), brake (bool), actions (names pressed since last read),
 *    pressed (Set) }
 */
export function readGamepad(pad, prevPressed = new Set(), { invertPitch = false, expo = 0.5 } = {}) {
  const axes = pad && pad.axes ? pad.axes : [];
  const buttons = pad && pad.buttons ? pad.buttons : [];
  // Left stick: roll (x) and pitch (y; stick pulled back = +y = nose up).
  const roll = shapeAxis(axes[0] || 0, GAMEPAD_DEADZONE, expo);
  let pitch = shapeAxis(axes[1] || 0, GAMEPAD_DEADZONE, expo);
  if (invertPitch) pitch = -pitch;
  // Right stick x: rudder.
  const yaw = shapeAxis(axes[2] || 0, GAMEPAD_DEADZONE, expo);

  const throttleRate = buttonValue(buttons[THROTTLE_UP]) - buttonValue(buttons[THROTTLE_DOWN]);
  const brake = buttonValue(buttons[BRAKE_BUTTON]) > 0.5;

  const pressed = new Set();
  const actions = [];
  for (let i = 0; i < buttons.length; i++) {
    if (buttonValue(buttons[i]) > 0.5) {
      pressed.add(i);
      if (!prevPressed.has(i) && GAMEPAD_BUTTON_ACTIONS[i]) actions.push(GAMEPAD_BUTTON_ACTIONS[i]);
    }
  }
  return { pitch, roll, yaw, throttleRate: Math.abs(throttleRate) < 0.05 ? 0 : throttleRate, brake, actions, pressed };
}
