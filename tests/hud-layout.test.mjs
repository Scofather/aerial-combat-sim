import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { defaultTouchUI } from '../docs/js/touch.js';
import { hudSpread, stackLabel } from '../docs/js/hud.js';

const win = (coarse, extra = {}) => ({ matchMedia: (q) => ({ matches: q === '(pointer: coarse)' && coarse }), ...extra });

test('touch UI starts on for phones and tablets, off for a touchscreen PC with a mouse', () => {
  assert.equal(defaultTouchUI(win(true)), true);
  assert.equal(defaultTouchUI(win(false, { ontouchstart: null, navigator: { maxTouchPoints: 10 } })), false);
  assert.equal(defaultTouchUI({ ontouchstart: null }), true, 'no matchMedia: fall back to touch events');
  assert.equal(defaultTouchUI({}), false);
});

test('the phone throttle gauge clears the thumb buttons, including past a camera cutout', () => {
  for (const [width, edge] of [[800, 220], [915, 220], [915, 252]]) {
    const cx = width / 2;
    const gaugeLeft = cx - hudSpread(true, cx, width, edge) - 72;
    assert.ok(gaugeLeft >= edge + 4, `width ${width}, buttons end at ${edge}: gauge starts at ${gaugeLeft}`);
  }
  assert.equal(hudSpread(false, 720, 1440), 225, 'desktop spread is unchanged');
});

test('a label that would print over another moves above it', () => {
  const placed = [];
  const gate = stackLabel(placed, { x: 600, y: 150, width: 120 });
  const strip = stackLabel(placed, { x: 600, y: 146, width: 110 });
  const far = stackLabel(placed, { x: 100, y: 146, width: 110 });
  assert.equal(gate, 150);
  assert.ok(gate - strip >= 12, `strip label at ${strip} still overlaps gate label at ${gate}`);
  assert.equal(far, 146, 'labels that do not collide stay put');
});

test('the physics panel sits above the touch controls on non-phone screens', () => {
  const css = fs.readFileSync(new URL('../docs/css/styles.css', import.meta.url), 'utf8');
  assert.match(css, /body\.touch:not\(\.phone\) \.telemetry-card\s*\{[^}]*bottom:\s*calc\(/);
});
