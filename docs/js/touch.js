// Phone & tablet controls: a floating flight stick, a drag throttle, action buttons, optional
// tilt steering and haptics. The pure helpers at the top are unit tested; the TouchFlightControls
// class wires them to the DOM in #touch-controls.

import { shapeAxis } from './input.js';

/** True on a phone-sized touch screen (not a tablet or a touch laptop). */
/**
 * Whether the on-screen controls start visible. Only when touch is the main pointer: a PC with a
 * touchscreen and a mouse reports touch points too, and can still switch them on with TOUCH UI.
 */
export function defaultTouchUI(win = globalThis) {
  try {
    if (win.matchMedia) return !!win.matchMedia('(pointer: coarse)').matches;
  } catch (_) { /* fall through */ }
  return 'ontouchstart' in win;
}

export function isPhoneDevice(win = globalThis) {
  try {
    const coarse = win.matchMedia && win.matchMedia('(pointer: coarse)').matches;
    const s = win.screen || {};
    return !!coarse && Math.min(s.width || Infinity, s.height || Infinity) <= 540;
  } catch (_) {
    return false;
  }
}

/**
 * Stick deflection for a finger `dx`, `dy` pixels from the stick centre, `radius` pixels at full
 * deflection. Clamped to the unit circle; `y` > 0 = finger below centre = pull back (nose up).
 */
export function stickVector(dx, dy, radius) {
  const r = Math.max(1, radius);
  let x = dx / r;
  let y = dy / r;
  const len = Math.hypot(x, y);
  if (len > 1) { x /= len; y /= len; }
  return { x, y };
}

/**
 * Device tilt as {roll, pitch} in degrees for how the screen is turned (`angle` from
 * screen.orientation: 0 portrait, 90 landscape with the top of the phone to the left, 270 to the
 * right). roll > 0 = right side of the screen dipped; pitch > 0 = top edge tipped away (push).
 */
export function tiltAxes(beta, gamma, angle) {
  const a = ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
  switch (a) {
    case 90: return { roll: beta, pitch: gamma };
    case 270: return { roll: -beta, pitch: -gamma };
    case 180: return { roll: -gamma, pitch: beta };
    default: return { roll: gamma, pitch: -beta };
  }
}

/**
 * Stick input from tilt: degrees away from the `neutral` hold, full deflection at `rangeDeg`,
 * with a small dead zone so a steady hand flies straight. Same sign convention as stickVector.
 */
export function tiltToStick(tilt, neutral, rangeDeg = 25, deadDeg = 2) {
  const axis = (d) => {
    if (Math.abs(d) <= deadDeg) return 0;
    return Math.sign(d) * Math.min(1, (Math.abs(d) - deadDeg) / (rangeDeg - deadDeg));
  };
  return { x: axis(tilt.roll - neutral.roll), y: axis(neutral.pitch - tilt.pitch) };
}

// Keyboard hints in banners and cards, said the touch way.
const TOUCH_PHRASES = [
  [/HOLD \[SHIFT\] TO THROTTLE UP & ROTATE \[S\]/g, 'SLIDE THROTTLE UP, PULL BACK TO ROTATE'],
  [/HOLD \[SHIFT\] FULL THROTTLE TO LAUNCH!?/g, 'SLIDE THROTTLE TO FULL TO LAUNCH!'],
  [/PRESS \[K\] FOR AIRSHOW SMOKE/g, 'TAP SMOKE FOR AIRSHOW SMOKE'],
  [/PRESS \[G\] FOR GEAR/g, 'TAP GEAR'],
  [/PRESS \[R\] TO RECOVER/g, 'TAP LAB, THEN LEVEL ATTITUDE'],
  [/HOLD \[B\] TO BRAKE/g, 'HOLD BRAKE'],
  [/PRESS \[C\] OR D-PAD DOWN TO RETRY/g, 'TAP RETRY TO GO AGAIN'],
  [/PRESS \[T\] TO GO AGAIN/g, 'TAP GO AGAIN FOR ANOTHER RUN']
];

/** Rewrites keyboard hints ("HOLD [B] TO BRAKE") for touch; strips any other "[KEY]". */
export function touchText(text) {
  let out = String(text);
  for (const [re, rep] of TOUCH_PHRASES) out = out.replace(re, rep);
  return out.replace(/\s*\[[A-Z0-9 ]{1,6}\]/g, '');
}

/** Short vibration if the device and the setting allow it. */
export function haptic(pattern, enabled = true) {
  try {
    if (enabled && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(pattern);
  } catch (_) { /* not allowed */ }
}

/**
 * On-screen flight controls. `opts`:
 *   getThrottle() / setThrottle(v)  throttle 0..1
 *   onAction(name, down)            'gear' | 'flaps' | 'smoke' | 'camera' | 'retry' (down only), 'brake' (down + up)
 *   expo()                          stick response curve (STICK_RESPONSES value)
 *   hapticsOn()                     whether to vibrate
 */
export class TouchFlightControls {
  constructor(root, opts) {
    this.root = root;
    this.opts = opts;
    this.stick = { x: 0, y: 0, active: false, id: null, cx: 0, cy: 0 };
    this.tilt = { enabled: false, raw: null, neutral: { roll: 0, pitch: 0 }, needsCalibrate: true };
    this.throttleDrag = null;
    this.side = 'right';
    this.radius = 58;

    this.stickArea = root.querySelector('#tc-stick-area');
    this.stickBase = root.querySelector('#tc-stick-base');
    this.stickKnob = root.querySelector('#tc-stick-knob');
    this.throttleEl = root.querySelector('#tc-throttle');
    this.throttleFill = root.querySelector('#touch-throttle-fill');
    this.throttleText = root.querySelector('#tc-throttle-value');

    this.bindStick();
    this.bindThrottle();
    this.bindButtons();
    this.onOrientation = (e) => {
      if (e.beta === null || e.gamma === null) return;
      this.tilt.raw = tiltAxes(e.beta, e.gamma, screenAngle());
      if (this.tilt.needsCalibrate) this.calibrate();
    };
  }

  /** {x: roll, y: pitch} in -1..1 from the stick, plus tilt when it is on. */
  axes() {
    let x = 0;
    let y = 0;
    if (this.stick.active) {
      const expo = this.opts.expo ? this.opts.expo() : 0.5;
      x = shapeAxis(this.stick.x, 0.06, expo);
      y = shapeAxis(this.stick.y, 0.06, expo);
    }
    if (this.tilt.enabled && this.tilt.raw) {
      const t = tiltToStick(this.tilt.raw, this.tilt.neutral);
      x = Math.max(-1, Math.min(1, x + t.x));
      y = Math.max(-1, Math.min(1, y + t.y));
    }
    return { x, y, active: this.stick.active || (this.tilt.enabled && !!this.tilt.raw) };
  }

  setSide(side) {
    this.side = side === 'left' ? 'left' : 'right';
    this.root.classList.toggle('stick-left', this.side === 'left');
    this.releaseStick();
  }

  /** Turns tilt steering on or off. Resolves to whether it is on (permission can be refused). */
  async setTilt(on) {
    if (!on) {
      this.tilt.enabled = false;
      window.removeEventListener('deviceorientation', this.onOrientation);
      return false;
    }
    try {
      const DOE = window.DeviceOrientationEvent;
      if (DOE && typeof DOE.requestPermission === 'function' && (await DOE.requestPermission()) !== 'granted') return false;
    } catch (_) {
      return false;
    }
    this.tilt.enabled = true;
    this.tilt.needsCalibrate = true;
    window.addEventListener('deviceorientation', this.onOrientation);
    return true;
  }

  /** The current hold becomes level flight. */
  calibrate() {
    if (!this.tilt.raw) { this.tilt.needsCalibrate = true; return; }
    this.tilt.neutral = { ...this.tilt.raw };
    this.tilt.needsCalibrate = false;
  }

  syncThrottle() {
    const v = this.opts.getThrottle();
    if (this.throttleFill) this.throttleFill.style.height = `${Math.round(v * 100)}%`;
    if (this.throttleText) this.throttleText.textContent = `${Math.round(v * 100)}%`;
  }

  // ---- stick: appears under the thumb anywhere in its half of the screen ----

  bindStick() {
    const area = this.stickArea;
    area.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.stick.active) return;
      const t = e.changedTouches[0];
      const rect = area.getBoundingClientRect();
      const m = this.radius + 8;
      // Centre under the thumb, kept far enough from the edges for full travel.
      this.stick.cx = Math.max(rect.left + m, Math.min(rect.right - m, t.clientX));
      this.stick.cy = Math.max(rect.top + m, Math.min(rect.bottom - m, t.clientY));
      this.stick.active = true;
      this.stick.id = t.identifier;
      this.stickBase.classList.add('live');
      this.stickBase.style.left = `${this.stick.cx - rect.left}px`;
      this.stickBase.style.top = `${this.stick.cy - rect.top}px`;
      this.moveStick(t);
      haptic(8, this.opts.hapticsOn());
    }, { passive: false });
    area.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (t.identifier === this.stick.id) this.moveStick(t);
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) if (t.identifier === this.stick.id) this.releaseStick();
    };
    area.addEventListener('touchend', end);
    area.addEventListener('touchcancel', end);
  }

  moveStick(t) {
    const v = stickVector(t.clientX - this.stick.cx, t.clientY - this.stick.cy, this.radius);
    this.stick.x = v.x;
    this.stick.y = v.y;
    this.stickKnob.style.transform = `translate(${(v.x * this.radius).toFixed(1)}px, ${(v.y * this.radius).toFixed(1)}px)`;
  }

  releaseStick() {
    this.stick.active = false;
    this.stick.id = null;
    this.stick.x = 0;
    this.stick.y = 0;
    this.stickKnob.style.transform = 'translate(0px, 0px)';
    this.stickBase.classList.remove('live');
    this.stickBase.style.left = '';
    this.stickBase.style.top = '';
  }

  // ---- throttle: drag up / down (relative, so touching it never jumps the power) ----

  bindThrottle() {
    const el = this.throttleEl;
    el.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      this.throttleDrag = { id: t.identifier, y: t.clientY, start: this.opts.getThrottle(), detent: Math.round(this.opts.getThrottle() * 4) };
      el.classList.add('pressed');
    }, { passive: false });
    el.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const d = this.throttleDrag;
      if (!d) return;
      for (const t of e.changedTouches) {
        if (t.identifier !== d.id) continue;
        const h = el.getBoundingClientRect().height;
        const v = Math.max(0, Math.min(1, d.start - (t.clientY - d.y) / (h * 0.85)));
        this.opts.setThrottle(v);
        // A tick at 0, 25, 50, 75 and 100 %.
        const detent = Math.round(v * 4);
        if (detent !== d.detent && Math.abs(v * 4 - detent) < 0.06) {
          d.detent = detent;
          haptic(6, this.opts.hapticsOn());
        }
      }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (this.throttleDrag && t.identifier === this.throttleDrag.id) {
          this.throttleDrag = null;
          el.classList.remove('pressed');
        }
      }
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }

  // ---- buttons: data-action on each; brake is hold-to-use ----

  bindButtons() {
    for (const btn of this.root.querySelectorAll('[data-action]')) {
      const action = btn.dataset.action;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        btn.classList.add('pressed');
        haptic(10, this.opts.hapticsOn());
        this.opts.onAction(action, true);
      }, { passive: false });
      const up = () => {
        btn.classList.remove('pressed');
        if (action === 'brake') this.opts.onAction(action, false);
      };
      btn.addEventListener('touchend', up);
      btn.addEventListener('touchcancel', up);
      // Mouse / pen fallback (desktop testing, Samsung DeX)
      btn.addEventListener('click', (e) => {
        if (e.pointerType === 'touch' || e.detail === 0) return;
        if (action !== 'brake') this.opts.onAction(action, true);
      });
    }
  }
}

function screenAngle() {
  try {
    if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
  } catch (_) { /* fall through */ }
  return typeof window.orientation === 'number' ? window.orientation : 0;
}
