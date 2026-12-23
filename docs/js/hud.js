// Sandbox Flight Avionics Heads-Up Display (HUD), Compass Tape, Airport/Carrier Waypoints, Variometer & Archipelago Map
import { Vec3, Mat4 } from './math3d.js';
import { SANDBOX_LOCATIONS } from './physics.js';

const HUD_GREEN = '#3bf28c';
const HUD_GREEN_DIM = 'rgba(59, 242, 140, 0.42)';
const HUD_CYAN = '#38bdf8';
const HUD_AMBER = '#f5a623';
const HUD_RED = '#ff4d4d';

/**
 * Distance from screen centre to the speed and altitude boxes. On a phone the throttle gauge (72px
 * outside the speed box) has to stay clear of the thumb buttons, whose inner edge is `thumbEdge`.
 */
export function hudSpread(isPhone, cx, width, thumbEdge = 220) {
  if (!isPhone) return Math.min(width * 0.28, 225);
  return Math.max(60, Math.min(cx - thumbEdge - 80, 175));
}

/** Returns the y for a centred label, moved up until it overlaps none in `placed`, and records it. */
export function stackLabel(placed, { x, y, width }, lineHeight = 12) {
  let top = y;
  let hit;
  while ((hit = placed.find((p) => Math.abs(p.x - x) < (p.width + width) / 2 && Math.abs(p.y - top) < lineHeight))) {
    top = hit.y - lineHeight;
  }
  placed.push({ x, y: top, width });
  return top;
}

export class AvionicsHUD {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    return { w: this.canvas.clientWidth, h: this.canvas.clientHeight, dpr };
  }

  render(state, viewProj, timeSec) {
    const { w, h, dpr } = this.resize();
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    if (!state.inFlight || !state.hudVisible) {
      ctx.restore();
      return;
    }

    const player = state.player;
    const body = player.body;
    const tel = body.telemetry;
    const cx = w * 0.5;
    const cy = h * 0.5;

    // 1. High-G Vignette (> 7G or < -2.5G)
    if (tel.gLoad > 7.0 || tel.gLoad < -2.5) {
      const isRed = tel.gLoad < -2.5;
      const color = isRed ? '190, 20, 20' : '0, 0, 0';
      const alpha = isRed
        ? Math.min(0.50, (-2.5 - tel.gLoad) / 3.2)
        : Math.min(0.62, (tel.gLoad - 7.0) / 4.8);
      const grad = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.25, cx, cy, Math.max(w, h) * 0.75);
      grad.addColorStop(0, `rgba(${color}, 0)`);
      grad.addColorStop(1, `rgba(${color}, ${alpha.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    if (state.cameraMode === 'cockpit') {
      this.drawCockpitFrame(ctx, w, h);
    }

    ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
    ctx.lineWidth = 1.4;

    // 2. Heading Compass Tape at top center
    this.drawHeadingTape(ctx, cx, 58, body);

    // 3. Boresight Nose Reference & True Airspeed Flight Path Vector (FPV)
    const forward = body.getForward();
    const boresightWorld = Vec3.addScaled(body.position, forward, 800);
    const boreScr = Mat4.projectToScreen(boresightWorld, viewProj, w, h);
    const bx = boreScr.inFront ? boreScr.x : cx;
    const by = boreScr.inFront ? boreScr.y : cy;

    ctx.strokeStyle = HUD_GREEN;
    ctx.beginPath();
    ctx.moveTo(bx - 14, by); ctx.lineTo(bx - 5, by);
    ctx.moveTo(bx + 5, by); ctx.lineTo(bx + 14, by);
    ctx.moveTo(bx, by - 10); ctx.lineTo(bx, by - 4);
    ctx.stroke();

    if (tel.speed > 4) {
      const velWorld = Vec3.addScaled(body.position, Vec3.normalizeSafe(body.velocity), 800);
      const fpv = Mat4.projectToScreen(velWorld, viewProj, w, h);
      if (fpv.inFront && fpv.onScreen) {
        ctx.strokeStyle = tel.isStalling ? HUD_RED : HUD_GREEN;
        ctx.beginPath();
        ctx.arc(fpv.x, fpv.y, 6.5, 0, Math.PI * 2);
        ctx.moveTo(fpv.x - 15, fpv.y); ctx.lineTo(fpv.x - 6.5, fpv.y);
        ctx.moveTo(fpv.x + 6.5, fpv.y); ctx.lineTo(fpv.x + 15, fpv.y);
        ctx.moveTo(fpv.x, fpv.y - 6.5); ctx.lineTo(fpv.x, fpv.y - 14);
        ctx.stroke();
      }
    }

    // 4. Artificial Horizon & Pitch Ladder
    this.drawPitchHorizon(ctx, cx, cy, body, Math.min(w, h));

    // 5. Left & Right Primary Flight Tapes + Config Indicators
    // On a phone the speed and altitude boxes must clear the thumb controls on both edges.
    const hudRadius = hudSpread(state.isPhone, cx, w, state.thumbEdge);
    this.drawPrimaryTapes(ctx, cx, cy, hudRadius, state, player, tel);

    // 5b. Landing aids: approach course & glideslope deviation, PAPI repeater, target speed
    if (state.approachInfo) {
      this.drawApproachGuide(ctx, cx, cy, hudRadius, state.approachInfo, tel);
    }

    // 6. 3D Airport, Carrier & Sky Ring Navigation Waypoint Markers
    if (state.waypointsVisible) {
      this.drawWaypoints(ctx, w, h, state, viewProj);
    }

    // 7. Archipelago Navigation Minimap (top-left below top bar so right side stays clear for Sandbox Lab drawer)
    if (state.isPhone) this.drawArchipelagoMap(ctx, 58, 100, 40, state);
    else this.drawArchipelagoMap(ctx, 74, 118, 52, state);

    // 8. Advisory Warnings (STALL / GEAR UP ON APPROACH)
    let warnY = cy - 118;
    ctx.textAlign = 'center';
    if (tel.isStalling && Math.floor(timeSec * 6) % 2 === 0) {
      ctx.font = '700 14px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = HUD_RED;
      ctx.fillText(`STALL  AoA ${tel.aoaDeg.toFixed(1)}°`, cx, warnY);
      warnY -= 20;
    } else if (!body.onGround && !body.gearDown && tel.agl < 65 && tel.airspeed < 95 && body.velocity.y < -1.5) {
      ctx.font = '700 13px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = HUD_AMBER;
      ctx.fillText(state.touchVisible ? 'CHECK LANDING GEAR' : 'CHECK LANDING GEAR [G]', cx, warnY);
    }

    ctx.restore();
  }

  /**
   * ILS-style approach display. Glideslope scale right of centre (diamond = where the glideslope is:
   * below centre means you are high), course scale below centre (diamond right = fly right).
   * One dot = 0.35 deg of glideslope or 1.25 deg of course.
   */
  drawApproachGuide(ctx, cx, cy, offset, info, tel) {
    const DOT = 14;
    const clampDots = (v) => Math.max(-2.4, Math.min(2.4, v));
    const gsX = Math.min(this.canvas.clientWidth - 150, cx + offset - 34);
    // Below the aircraft in chase view, above the bottom panels
    const locY = Math.min(cy + 150, this.canvas.clientHeight - 130);
    const onGs = Math.abs(info.gsDeg) < 0.35;
    const onLoc = Math.abs(info.locDeg) < 1.25;

    ctx.save();
    ctx.lineWidth = 1.4;

    // Scales
    ctx.strokeStyle = HUD_GREEN_DIM;
    ctx.fillStyle = HUD_GREEN_DIM;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      if (i === 0) {
        ctx.moveTo(gsX - 8, cy); ctx.lineTo(gsX + 8, cy);
        ctx.moveTo(cx, locY - 8); ctx.lineTo(cx, locY + 8);
        ctx.stroke();
      } else {
        ctx.arc(gsX, cy + i * DOT, 2.4, 0, Math.PI * 2);
        ctx.arc(cx + i * DOT, locY, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const diamond = (x, y, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y - 7); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 6, y);
      ctx.closePath();
      ctx.fill();
    };
    diamond(gsX, cy + clampDots(info.gsDeg / 0.35) * DOT, onGs ? HUD_GREEN : HUD_AMBER);
    diamond(cx + clampDots(info.locDeg / 1.25) * DOT, locY, onLoc ? HUD_GREEN : HUD_AMBER);

    ctx.font = '600 9px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = HUD_GREEN;
    ctx.textAlign = 'center';
    ctx.fillText('GS', gsX, cy - 2.4 * DOT - 6);

    // Caption: approach, distance, height cue, PAPI repeater, target speed
    const a = info.approach;
    const km = Math.max(0, info.toThresholdM) / 1000;
    const gsText = onGs ? 'ON SLOPE' : (info.gsDeg > 0 ? 'HIGH' : 'LOW');
    ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(`${a.label}  ${km.toFixed(1)} KM  ${a.glideDeg.toFixed(1)}°  ${gsText}`, cx, locY + 26);

    // PAPI repeater: four boxes, white = high side
    const papiY = locY + 40;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i < info.papiWhite ? '#f4f1ea' : HUD_RED;
      ctx.beginPath();
      ctx.arc(cx - 21 + i * 14, papiY, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (info.targetSpeedMs) {
      const tgtKt = info.targetSpeedMs * 1.94384;
      const ktNow = tel.airspeed * 1.94384;
      const ratio = ktNow / tgtKt;
      ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = ratio > 1.15 ? HUD_AMBER : (ratio < 0.85 ? HUD_RED : HUD_GREEN);
      const trend = ratio > 1.15 ? 'FAST' : (ratio < 0.85 ? 'SLOW' : 'ON SPEED');
      ctx.fillText(`TGT ${Math.round(tgtKt)} KT · ${trend}`, cx, papiY + 20);
    }

    // Wind relative to the runway: head/tail and crosswind (arrow shows which way it pushes you)
    if (info.wind) {
      const headKt = Math.round(info.wind.headwind * 1.94384);
      const crossKt = Math.round(Math.abs(info.wind.crossFromRight) * 1.94384);
      const parts = [headKt >= 0 ? `HEAD ${headKt}` : `TAIL ${-headKt}`];
      if (crossKt >= 1) parts.push(`X ${crossKt} ${info.wind.crossFromRight > 0 ? '◀' : '▶'}`);
      ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = crossKt >= 15 || headKt <= -5 ? HUD_AMBER : HUD_GREEN;
      ctx.fillText(`WIND ${parts.join(' · ')} KT`, cx, papiY + (info.targetSpeedMs ? 36 : 20));
    }
    ctx.restore();
  }

  drawCockpitFrame(ctx, w, h) {
    ctx.save();
    ctx.strokeStyle = 'rgba(20, 30, 40, 0.88)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(w * 0.14, h);
    ctx.quadraticCurveTo(w * 0.24, h * 0.14, w * 0.5, h * 0.10);
    ctx.quadraticCurveTo(w * 0.76, h * 0.14, w * 0.86, h);
    ctx.stroke();

    ctx.fillStyle = 'rgba(59, 242, 140, 0.02)';
    ctx.strokeStyle = 'rgba(59, 242, 140, 0.20)';
    ctx.lineWidth = 1.4;
    const gw = Math.min(390, w * 0.56);
    const gh = Math.min(285, h * 0.52);
    ctx.fillRect((w - gw) * 0.5, (h - gh) * 0.5, gw, gh);
    ctx.strokeRect((w - gw) * 0.5, (h - gh) * 0.5, gw, gh);
    ctx.restore();
  }

  drawHeadingTape(ctx, cx, topY, body) {
    const fwd = body.getForward();
    // 0 deg = North (+Z), 90 deg = East (-X), 180 deg = South (-Z), 270 deg = West (+X)
    let hdg = Math.atan2(-fwd.x, fwd.z) * (180 / Math.PI);
    if (hdg < 0) hdg += 360;

    const tapeW = 210;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 16, 22, 0.52)';
    ctx.strokeStyle = HUD_GREEN_DIM;
    ctx.fillRect(cx - tapeW * 0.5, topY - 14, tapeW, 24);
    ctx.strokeRect(cx - tapeW * 0.5, topY - 14, tapeW, 24);

    ctx.beginPath();
    ctx.rect(cx - tapeW * 0.5, topY - 14, tapeW, 24);
    ctx.clip();

    const pxPerDeg = 2.4;
    const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW', 360: 'N' };
    ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = HUD_GREEN;

    const startDeg = Math.floor((hdg - 50) / 15) * 15;
    const endDeg = Math.ceil((hdg + 50) / 15) * 15;
    for (let d = startDeg; d <= endDeg; d += 15) {
      const norm = ((d % 360) + 360) % 360;
      const x = cx + (d - hdg) * pxPerDeg;
      ctx.beginPath();
      ctx.moveTo(x, topY + 10);
      ctx.lineTo(x, topY + 5);
      ctx.stroke();
      const txt = labels[norm] || `${String(Math.round(norm / 10)).padStart(2, '0')}`;
      ctx.fillText(txt, x, topY + 1);
    }
    ctx.restore();

    // Lubber caret
    ctx.fillStyle = HUD_GREEN;
    ctx.beginPath();
    ctx.moveTo(cx, topY + 11);
    ctx.lineTo(cx - 4, topY + 17);
    ctx.lineTo(cx + 4, topY + 17);
    ctx.closePath();
    ctx.fill();
  }

  drawPitchHorizon(ctx, cx, cy, body, minDim) {
    const fwd = body.getForward();
    const right = body.getRight();
    const up = body.getUp();

    const pitchRad = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
    const rollRad = Math.atan2(right.y, up.y);
    const pxPerDeg = minDim * 0.0068;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rollRad);

    ctx.beginPath();
    ctx.rect(-115, -100, 230, 200);
    ctx.clip();

    ctx.strokeStyle = HUD_GREEN_DIM;
    ctx.fillStyle = HUD_GREEN_DIM;
    ctx.font = '500 10px "JetBrains Mono", Consolas, monospace';
    ctx.lineWidth = 1.2;

    const pitchDeg = pitchRad * (180 / Math.PI);
    for (let deg = -80; deg <= 80; deg += 10) {
      const dy = (pitchDeg - deg) * pxPerDeg;
      if (Math.abs(dy) > 105) continue;

      if (deg === 0) {
        ctx.strokeStyle = HUD_GREEN;
        ctx.beginPath();
        ctx.moveTo(-88, dy); ctx.lineTo(-26, dy);
        ctx.moveTo(26, dy); ctx.lineTo(88, dy);
        ctx.stroke();
        ctx.strokeStyle = HUD_GREEN_DIM;
      } else {
        const halfW = 48;
        const gap = 18;
        const tick = deg > 0 ? 5 : -5;
        ctx.beginPath();
        if (deg < 0) ctx.setLineDash([5, 4]);
        else ctx.setLineDash([]);
        ctx.moveTo(-halfW, dy + tick);
        ctx.lineTo(-halfW, dy);
        ctx.lineTo(-gap, dy);
        ctx.moveTo(gap, dy);
        ctx.lineTo(halfW, dy);
        ctx.lineTo(halfW, dy + tick);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.textAlign = 'right';
        ctx.fillText(`${deg}`, -halfW - 5, dy + 3);
        ctx.textAlign = 'left';
        ctx.fillText(`${deg}`, halfW + 5, dy + 3);
      }
    }

    ctx.restore();
  }

  drawPrimaryTapes(ctx, cx, cy, offset, state, player, tel) {
    const leftX = Math.max(72, cx - offset);
    const rightX = Math.min(this.canvas.clientWidth - 82, cx + offset);
    const body = player.body;

    // Left: Airspeed (Knots + m/s + Mach + G + AoA)
    const knots = tel.airspeed * 1.94384;
    ctx.strokeStyle = HUD_GREEN;
    ctx.fillStyle = 'rgba(8, 16, 20, 0.56)';
    ctx.fillRect(leftX - 58, cy - 16, 66, 32);
    ctx.strokeRect(leftX - 58, cy - 16, 66, 32);

    ctx.fillStyle = HUD_GREEN;
    ctx.textAlign = 'right';
    ctx.font = '700 14px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(`${Math.round(knots)}`, leftX - 14, cy + 5);
    ctx.font = '500 9px "JetBrains Mono", Consolas, monospace';
    ctx.fillText('KT', leftX + 4, cy + 4);

    ctx.textAlign = 'left';
    ctx.font = '500 11px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(`${tel.airspeed.toFixed(0)} m/s`, leftX - 58, cy + 32);
    ctx.fillText(`M ${tel.mach.toFixed(2)}`, leftX - 58, cy + 46);
    ctx.fillStyle = Math.abs(tel.gLoad) > 6.5 ? HUD_AMBER : HUD_GREEN;
    ctx.fillText(`${tel.gLoad.toFixed(1)} G`, leftX - 58, cy + 60);
    ctx.fillStyle = tel.isStalling ? HUD_RED : HUD_GREEN;
    ctx.fillText(`AoA ${tel.aoaDeg.toFixed(1)}°`, leftX - 58, cy + 74);

    // Throttle gauge
    const barX = leftX - 72;
    const barH = 92;
    const barY = cy - 46;
    ctx.strokeStyle = HUD_GREEN_DIM;
    ctx.strokeRect(barX, barY, 7, barH);
    const fillH = barH * player.throttle;
    const isAB = player.throttle > 0.82 && (body.spec.id === 'ModernJet' || body.spec.id === 'DeltaInterceptor');
    ctx.fillStyle = isAB ? HUD_AMBER : HUD_GREEN;
    ctx.fillRect(barX + 1, barY + barH - fillH, 5, fillH);
    ctx.font = '500 9.5px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(isAB ? 'A/B ON' : `THR ${Math.round(player.throttle * 100)}%`, leftX - 58, cy - 26);

    // Right: Altitude MSL + Radar Altimeter AGL + Vertical Speed / Thermal Lift + Systems
    ctx.strokeStyle = HUD_GREEN;
    ctx.fillStyle = 'rgba(8, 16, 20, 0.56)';
    ctx.fillRect(rightX - 8, cy - 16, 74, 32);
    ctx.strokeRect(rightX - 8, cy - 16, 74, 32);

    ctx.fillStyle = HUD_GREEN;
    ctx.textAlign = 'right';
    ctx.font = '700 14px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(`${Math.round(tel.altitude)}`, rightX + 47, cy + 5);
    ctx.font = '500 9px "JetBrains Mono", Consolas, monospace';
    ctx.fillText('M', rightX + 61, cy + 4);

    ctx.textAlign = 'left';
    ctx.font = '500 10.5px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = tel.agl < 50 ? HUD_AMBER : HUD_GREEN;
    ctx.fillText(body.onGround ? `ON ${body.surfaceType.toUpperCase()}` : `AGL ${Math.round(tel.agl)}m`, rightX - 8, cy - 26);

    const vsi = body.velocity.y;
    ctx.fillStyle = HUD_GREEN;
    ctx.fillText(`VSI ${vsi >= 0 ? '+' : ''}${vsi.toFixed(1)} m/s`, rightX - 8, cy + 32);

    // Flight config status pills (Gear, Flaps, Brakes, Smoke, Thermal Lift)
    ctx.fillStyle = body.gearDown ? HUD_GREEN : HUD_GREEN_DIM;
    ctx.fillText(`GEAR ${body.gearDown ? 'DOWN' : 'UP'}`, rightX - 8, cy + 46);

    ctx.fillStyle = body.flaps01 > 0 ? HUD_AMBER : HUD_GREEN_DIM;
    ctx.fillText(`FLAPS ${Math.round(body.flaps01 * 100)}%`, rightX - 8, cy + 60);

    if (body.brakes01 > 0.1) {
      ctx.fillStyle = HUD_AMBER;
      ctx.fillText(body.onGround ? 'WHEEL BRK' : 'AIRBRAKE', rightX - 8, cy + 74);
    } else if (tel.updraftMs > 0.6) {
      ctx.fillStyle = HUD_CYAN;
      ctx.fillText(`THERMAL +${tel.updraftMs.toFixed(1)}`, rightX - 8, cy + 74);
    } else if (state.smokeColor !== 'off') {
      ctx.fillStyle = HUD_CYAN;
      ctx.fillText(`SMOKE ${state.smokeColor.toUpperCase()}`, rightX - 8, cy + 74);
    }
  }

  drawWaypoints(ctx, w, h, state, viewProj) {
    const pPos = state.player.body.position;
    const locs = [
      SANDBOX_LOCATIONS.mainRunway,
      SANDBOX_LOCATIONS.carrier,
      SANDBOX_LOCATIONS.mountainStrip
    ];

    ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = 'center';

    // The next gate's label is placed first so it keeps its spot; others move up out of its way.
    const placed = [];
    const ring = state.ringsEnabled ? state.rings[state.nextRingIndex] : null;
    let gate = null;
    if (ring) {
      const dist = Vec3.distance(pPos, ring.position);
      const scr = Mat4.projectToScreen(ring.position, viewProj, w, h);
      if (scr.inFront && scr.onScreen) {
        const text = `GATE ${state.nextRingIndex + 1}/${state.rings.length} · ${Math.round(dist)}m`;
        gate = { scr, text, y: stackLabel(placed, { x: scr.x, y: scr.y - 15, width: ctx.measureText(text).width }) };
      }
    }

    for (const loc of locs) {
      const wpPos = { x: loc.x, y: loc.elevation + 24, z: loc.z };
      const dist = Vec3.distance(pPos, wpPos);
      if (dist < 140) continue; // Don't clutter HUD while sitting right on that runway
      const scr = Mat4.projectToScreen(wpPos, viewProj, w, h);
      if (!scr.inFront || !scr.onScreen) continue;

      ctx.save();
      ctx.translate(scr.x, scr.y);
      ctx.rotate(Math.PI * 0.25);
      ctx.strokeStyle = loc.id === 'carrier' ? HUD_CYAN : HUD_GREEN_DIM;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.restore();

      ctx.fillStyle = loc.id === 'carrier' ? HUD_CYAN : HUD_GREEN_DIM;
      const dStr = dist >= 1000 ? `${(dist / 1000).toFixed(1)}km` : `${Math.round(dist)}m`;
      const text = `${loc.shortCode} ${dStr}`;
      ctx.fillText(text, scr.x, stackLabel(placed, { x: scr.x, y: scr.y - 11, width: ctx.measureText(text).width }));
    }

    // Ghost replay: easy to lose against terrain or cloud once it is more than a few lengths away
    if (state.ghost) {
      const dist = Vec3.distance(pPos, state.ghost.position);
      const scr = Mat4.projectToScreen(state.ghost.position, viewProj, w, h);
      if (dist > 60 && scr.inFront && scr.onScreen) {
        ctx.strokeStyle = 'rgba(170, 205, 255, 0.85)';
        ctx.fillStyle = 'rgba(170, 205, 255, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, 9, 0, Math.PI * 2);
        ctx.stroke();
        const text = `GHOST ${dist >= 1000 ? `${(dist / 1000).toFixed(1)}km` : `${Math.round(dist)}m`}`;
        ctx.fillText(text, scr.x, stackLabel(placed, { x: scr.x, y: scr.y - 14, width: ctx.measureText(text).width }));
      }
    }

    // Highlight Next Active Sky Ring
    if (gate) {
      ctx.strokeStyle = HUD_AMBER;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(gate.scr.x, gate.scr.y, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = HUD_AMBER;
      ctx.fillText(gate.text, gate.scr.x, gate.y);
    }
  }

  drawArchipelagoMap(ctx, rx, ry, rad, state) {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 24, 0.74)';
    ctx.strokeStyle = 'rgba(59, 242, 140, 0.34)';
    ctx.lineWidth = 1.2;

    ctx.beginPath();
    ctx.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(59, 242, 140, 0.14)';
    ctx.beginPath();
    ctx.arc(rx, ry, rad * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    const pBody = state.player.body;
    const pFwd = pBody.getForward();
    const heading = Math.atan2(-pFwd.x, pFwd.z);
    const mapRange = 10500;

    const plotWorld = (wx, wz) => {
      const dx = wx - pBody.position.x;
      const dz = wz - pBody.position.z;
      const bearing = Math.atan2(-dx, dz) - heading;
      const frac = Math.min(0.90, Math.hypot(dx, dz) / mapRange);
      return {
        x: rx + Math.sin(bearing) * rad * frac,
        y: ry - Math.cos(bearing) * rad * frac
      };
    };

    // Plot Runways & Carrier icons
    for (const loc of [SANDBOX_LOCATIONS.mainRunway, SANDBOX_LOCATIONS.mountainStrip, SANDBOX_LOCATIONS.carrier]) {
      const pt = plotWorld(loc.x, loc.z);
      ctx.fillStyle = loc.id === 'carrier' ? HUD_CYAN : HUD_GREEN;
      ctx.fillRect(pt.x - 2.5, pt.y - 2.5, 5, 5);
    }

    // Plot Next Sky Ring
    if (state.ringsEnabled && state.rings[state.nextRingIndex]) {
      const r = state.rings[state.nextRingIndex];
      const pt = plotWorld(r.position.x, r.position.z);
      ctx.strokeStyle = HUD_AMBER;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Plot Formation Wingmen
    for (const wm of state.wingmen) {
      const pt = plotWorld(wm.body.position.x, wm.body.position.z);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player center aircraft icon
    ctx.fillStyle = HUD_GREEN;
    ctx.beginPath();
    ctx.moveTo(rx, ry - 4.5);
    ctx.lineTo(rx - 3.5, ry + 3.5);
    ctx.lineTo(rx + 3.5, ry + 3.5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }
}
