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
  12: 'ringRun'      // d-pad up
};
const BRAKE_BUTTON = 0;    // A / Cross (held)
const THROTTLE_UP = 7;     // RT / R2 (analog)
const THROTTLE_DOWN = 6;   // LT / L2 (analog)

/**
 * Deadzone, rescaled so the output still reaches 1, then a gentle expo curve: half linear, half
 * cubic. Small stick movements give fine control (the flare); full deflection is still full rate.
 */
export function shapeAxis(v, deadzone = GAMEPAD_DEADZONE) {
  const a = Math.abs(v);
  if (!Number.isFinite(v) || a <= deadzone) return 0;
  const n = Math.min(1, (a - deadzone) / (1 - deadzone));
  return Math.sign(v) * (0.5 * n + 0.5 * n * n * n);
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
export function readGamepad(pad, prevPressed = new Set(), { invertPitch = false } = {}) {
  const axes = pad && pad.axes ? pad.axes : [];
  const buttons = pad && pad.buttons ? pad.buttons : [];
  // Left stick: roll (x) and pitch (y; stick pulled back = +y = nose up).
  const roll = shapeAxis(axes[0] || 0);
  let pitch = shapeAxis(axes[1] || 0);
  if (invertPitch) pitch = -pitch;
  // Right stick x: rudder.
  const yaw = shapeAxis(axes[2] || 0);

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
