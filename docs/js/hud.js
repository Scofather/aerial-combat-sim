// Military Avionics Canvas 2D Heads-Up Display (HUD), Lead-Computing Sight, & 360 Tactical Radar
import { Vec3, Quat, Mat4 } from './math3d.js';

const HUD_GREEN = '#3bf28c';
const HUD_GREEN_DIM = 'rgba(59, 242, 140, 0.42)';
const HUD_AMBER = '#f5a623';
const HUD_RED = '#ff4d4d';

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

    if (!state.inFlight) {
      ctx.restore();
      return;
    }

    const player = state.player;
    const body = player.body;
    const tel = body.telemetry;
    const cx = w * 0.5;
    const cy = h * 0.5;

    // 1. High-G Blackout / Negative-G Redout & Damage Vignette
    if (tel.gLoad > 6.8 || tel.gLoad < -2.2 || player.hitFlash > 0) {
      let color = '0, 0, 0';
      let alpha = 0;
      if (player.hitFlash > 0) {
        color = '255, 50, 40';
        alpha = Math.min(0.45, player.hitFlash * 0.45);
      } else if (tel.gLoad > 6.8) {
        alpha = Math.min(0.68, (tel.gLoad - 6.8) / 4.5);
      } else {
        color = '190, 20, 20';
        alpha = Math.min(0.55, (-2.2 - tel.gLoad) / 3.0);
      }
      const grad = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.22, cx, cy, Math.max(w, h) * 0.72);
      grad.addColorStop(0, `rgba(${color}, 0)`);
      grad.addColorStop(1, `rgba(${color}, ${alpha.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Cockpit canopy frame lines in first-person mode
    if (state.cameraMode === 'cockpit') {
      this.drawCockpitFrame(ctx, w, h);
    }

    ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
    ctx.lineWidth = 1.4;

    // 2. Boresight Nose Crosshair & Prograde Flight Path Vector (FPV)
    const forward = body.getForward();
    const boresightWorld = Vec3.addScaled(body.position, forward, 800);
    const boreScr = Mat4.projectToScreen(boresightWorld, viewProj, w, h);
    const bx = boreScr.inFront ? boreScr.x : cx;
    const by = boreScr.inFront ? boreScr.y : cy;

    // Nose boresight "W" / "+" symbol
    ctx.strokeStyle = HUD_GREEN;
    ctx.beginPath();
    ctx.moveTo(bx - 14, by); ctx.lineTo(bx - 5, by);
    ctx.moveTo(bx + 5, by); ctx.lineTo(bx + 14, by);
    ctx.moveTo(bx, by - 10); ctx.lineTo(bx, by - 4);
    ctx.stroke();

    // True Velocity Flight Path Vector (shows real AoA drift!)
    if (tel.speed > 5) {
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

    // 3. Artificial Horizon & Pitch Ladder around screen center
    this.drawPitchHorizon(ctx, cx, cy, body, Math.min(w, h));

    // 4. Airspeed (Left Tape) & Altitude (Right Tape)
    const hudRadius = Math.min(w * 0.28, 220);
    this.drawPrimaryTapes(ctx, cx, cy, hudRadius, player, tel, timeSec);

    // 5. Enemy Target Boxes, Lead-Computing Gun Pipper, & Missile Lock Diamond
    this.drawTargetSymbology(ctx, w, h, cx, cy, state, viewProj, timeSec);

    // 6. 360° Tactical Radar Scope (top-right below top bar)
    this.drawRadar(ctx, w - 76, 118, 54, state);

    // 7. Critical Warnings (STALL / PULL UP / MISSILE LAUNCH)
    let warnY = cy - 115;
    ctx.textAlign = 'center';
    if (state.incomingMissileAlert && Math.floor(timeSec * 8) % 2 === 0) {
      ctx.font = '700 15px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = HUD_RED;
      ctx.fillText('MISSILE LAUNCH — DEPLOY FLARES [C]', cx, warnY);
      warnY -= 22;
    }
    if (tel.isStalling && Math.floor(timeSec * 6) % 2 === 0) {
      ctx.font = '700 15px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = HUD_RED;
      ctx.fillText(`STALL WARNING  AoA ${tel.aoaDeg.toFixed(1)}°`, cx, warnY);
      warnY -= 22;
    } else if (tel.altitude < 160 && body.velocity.y < -18) {
      ctx.font = '700 15px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = HUD_AMBER;
      ctx.fillText('PULL UP', cx, warnY);
    }

    ctx.restore();
  }

  drawCockpitFrame(ctx, w, h) {
    ctx.save();
    ctx.strokeStyle = 'rgba(22, 32, 42, 0.88)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    // Canopy bow arch
    ctx.moveTo(w * 0.14, h);
    ctx.quadraticCurveTo(w * 0.24, h * 0.14, w * 0.5, h * 0.10);
    ctx.quadraticCurveTo(w * 0.76, h * 0.14, w * 0.86, h);
    ctx.stroke();

    // Subtle HUD combiner glass tint
    ctx.fillStyle = 'rgba(59, 242, 140, 0.025)';
    ctx.strokeStyle = 'rgba(59, 242, 140, 0.22)';
    ctx.lineWidth = 1.5;
    const gw = Math.min(380, w * 0.56);
    const gh = Math.min(280, h * 0.52);
    ctx.fillRect((w - gw) * 0.5, (h - gh) * 0.5, gw, gh);
    ctx.strokeRect((w - gw) * 0.5, (h - gh) * 0.5, gw, gh);
    ctx.restore();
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

    // Clip pitch ladder to clean central window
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
        // Main horizon bar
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

  drawPrimaryTapes(ctx, cx, cy, offset, player, tel, timeSec) {
    const leftX = Math.max(68, cx - offset);
    const rightX = Math.min(this.canvas.clientWidth - 68, cx + offset);

    // Left: Speed (Knots + m/s + Mach + Throttle)
    const knots = tel.speed * 1.94384;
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
    ctx.fillText(`${tel.speed.toFixed(0)} m/s`, leftX - 58, cy + 32);
    ctx.fillText(`M ${tel.mach.toFixed(2)}`, leftX - 58, cy + 46);
    ctx.fillStyle = tel.gLoad > 6.5 ? HUD_AMBER : HUD_GREEN;
    ctx.fillText(`${tel.gLoad.toFixed(1)} G`, leftX - 58, cy + 60);
    ctx.fillStyle = tel.isStalling ? HUD_RED : HUD_GREEN;
    ctx.fillText(`AoA ${tel.aoaDeg.toFixed(1)}°`, leftX - 58, cy + 74);

    // Throttle vertical gauge
    const barX = leftX - 72;
    const barH = 92;
    const barY = cy - 46;
    ctx.strokeStyle = HUD_GREEN_DIM;
    ctx.strokeRect(barX, barY, 7, barH);
    const fillH = barH * player.throttle;
    ctx.fillStyle = (player.throttle > 0.82 && player.body.spec.id !== 'VintageProp') ? HUD_AMBER : HUD_GREEN;
    ctx.fillRect(barX + 1, barY + barH - fillH, 5, fillH);
    ctx.font = '500 9px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(player.throttle > 0.82 && player.body.spec.id !== 'VintageProp' ? 'A/B' : `THR ${Math.round(player.throttle * 100)}%`, leftX - 58, cy - 26);

    // Right: Altitude (m) & Vertical Speed & Weapons/Hull
    ctx.strokeStyle = HUD_GREEN;
    ctx.fillStyle = 'rgba(8, 16, 20, 0.56)';
    ctx.fillRect(rightX - 8, cy - 16, 72, 32);
    ctx.strokeRect(rightX - 8, cy - 16, 72, 32);

    ctx.fillStyle = HUD_GREEN;
    ctx.textAlign = 'right';
    ctx.font = '700 14px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(`${Math.round(tel.altitude)}`, rightX + 46, cy + 5);
    ctx.font = '500 9px "JetBrains Mono", Consolas, monospace';
    ctx.fillText('M', rightX + 59, cy + 4);

    const vsi = player.body.velocity.y;
    ctx.textAlign = 'left';
    ctx.font = '500 11px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(`VSI ${vsi >= 0 ? '+' : ''}${vsi.toFixed(0)} m/s`, rightX - 8, cy + 32);
    ctx.fillText(`MSL ${player.missilesLeft}/${player.body.spec.missileCount}`, rightX - 8, cy + 46);
    ctx.fillText(`FLR ${player.flaresLeft}`, rightX - 8, cy + 60);

    const hpPct = Math.max(0, Math.round((player.hp / player.body.spec.maxHp) * 100));
    ctx.fillStyle = hpPct < 35 ? HUD_RED : (hpPct < 65 ? HUD_AMBER : HUD_GREEN);
    ctx.fillText(`HULL ${hpPct}%`, rightX - 8, cy - 26);
  }

  drawTargetSymbology(ctx, w, h, cx, cy, state, viewProj, timeSec) {
    const player = state.player;
    for (let i = 0; i < state.enemies.length; i++) {
      const enemy = state.enemies[i];
      if (!enemy.alive) continue;

      const isSelected = (enemy === state.lockedTarget);
      const dist = Vec3.distance(player.body.position, enemy.body.position);
      const proj = Mat4.projectToScreen(enemy.body.position, viewProj, w, h);

      if (proj.inFront && proj.onScreen) {
        const boxSize = isSelected ? 17 : 12;
        ctx.strokeStyle = isSelected ? (state.lockState === 'locked' ? HUD_RED : HUD_GREEN) : HUD_GREEN_DIM;
        ctx.lineWidth = isSelected ? 1.6 : 1.1;
        ctx.strokeRect(proj.x - boxSize * 0.5, proj.y - boxSize * 0.5, boxSize, boxSize);

        // Enemy Hull micro-bar
        const hpFrac = Math.max(0, enemy.hp / enemy.body.spec.maxHp);
        ctx.fillStyle = hpFrac < 0.35 ? HUD_RED : HUD_GREEN;
        ctx.fillRect(proj.x - boxSize * 0.5, proj.y - boxSize * 0.5 - 5, boxSize * hpFrac, 2.5);

        ctx.font = '500 10px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = isSelected ? HUD_GREEN : HUD_GREEN_DIM;
        ctx.textAlign = 'left';
        const distLabel = dist >= 1000 ? `${(dist / 1000).toFixed(1)}km` : `${Math.round(dist)}m`;
        ctx.fillText(`${enemy.callsign} ${distLabel}`, proj.x + boxSize * 0.5 + 5, proj.y + 3);

        // Selected Target: Lead-Computing Gun Pipper & Missile Seeker Diamond
        if (isSelected) {
          // Gun Lead Pipper (when within 1,300m)
          if (dist < 1300) {
            const muzzle = player.body.spec.gunMuzzleSpeed + player.body.telemetry.speed * 0.5;
            const tFlight = dist / muzzle;
            const leadWorld = Vec3.add(
              Vec3.addScaled(enemy.body.position, enemy.body.velocity, tFlight),
              { x: 0, y: 0.5 * 9.81 * tFlight * tFlight, z: 0 } // gravity drop compensation
            );
            const leadProj = Mat4.projectToScreen(leadWorld, viewProj, w, h);
            if (leadProj.inFront) {
              ctx.strokeStyle = dist < 850 ? HUD_AMBER : HUD_GREEN_DIM;
              ctx.beginPath();
              ctx.moveTo(proj.x, proj.y);
              ctx.lineTo(leadProj.x, leadProj.y);
              ctx.stroke();

              ctx.beginPath();
              ctx.arc(leadProj.x, leadProj.y, 9, 0, Math.PI * 2);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(leadProj.x, leadProj.y, 2, 0, Math.PI * 2);
              ctx.fillStyle = HUD_AMBER;
              ctx.fill();
            }
          }

          // IR Missile Lock Diamond
          if (state.lockProgress > 0.05) {
            const shrink = (1.0 - state.lockProgress) * 26;
            const dSize = 14 + shrink;
            ctx.save();
            ctx.translate(proj.x, proj.y);
            ctx.rotate(Math.PI * 0.25);
            ctx.strokeStyle = state.lockState === 'locked' ? HUD_RED : HUD_AMBER;
            ctx.lineWidth = 1.8;
            ctx.strokeRect(-dSize * 0.5, -dSize * 0.5, dSize, dSize);
            ctx.restore();

            if (state.lockState === 'locked') {
              ctx.fillStyle = HUD_RED;
              ctx.textAlign = 'center';
              ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
              ctx.fillText('SHOOT [X]', proj.x, proj.y + 26);
            }
          }
        }
      } else {
        // Off-screen bandit locator chevron along circular HUD perimeter
        const invCam = Quat.conjugate(player.body.orientation);
        const rel = Quat.transformVec3(Vec3.sub(enemy.body.position, player.body.position), invCam);
        // Screen right corresponds to -X in local coordinates, screen up is +Y
        const screenDx = -rel.x;
        const screenDy = -rel.y;
        const ang = Math.atan2(screenDy, screenDx);
        const ringR = Math.min(w, h) * 0.36;
        const ax = cx + Math.cos(ang) * ringR;
        const ay = cy + Math.sin(ang) * ringR;

        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = isSelected ? HUD_AMBER : HUD_GREEN_DIM;
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-6, -5.5);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-6, 5.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  drawRadar(ctx, rx, ry, rad, state) {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 24, 0.74)';
    ctx.strokeStyle = 'rgba(59, 242, 140, 0.36)';
    ctx.lineWidth = 1.2;

    ctx.beginPath();
    ctx.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner range ring & FOV cone
    ctx.strokeStyle = 'rgba(59, 242, 140, 0.16)';
    ctx.beginPath();
    ctx.arc(rx, ry, rad * 0.5, 0, Math.PI * 2);
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - rad * 0.55, ry - rad * 0.82);
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + rad * 0.55, ry - rad * 0.82);
    ctx.stroke();

    // Player center triangle
    ctx.fillStyle = HUD_GREEN;
    ctx.beginPath();
    ctx.moveTo(rx, ry - 4);
    ctx.lineTo(rx - 3, ry + 3);
    ctx.lineTo(rx + 3, ry + 3);
    ctx.closePath();
    ctx.fill();

    const pBody = state.player.body;
    const pFwd = pBody.getForward();
    const heading = Math.atan2(-pFwd.x, pFwd.z); // 0 = +Z, +angle = starboard (-X)
    const maxRadarRange = 5500;

    // Plot enemies
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.alive) continue;
      const dx = e.body.position.x - pBody.position.x;
      const dz = e.body.position.z - pBody.position.z;
      // Convert world (+X left, +Z fwd) into player-heading-up radar space
      const worldBearing = Math.atan2(-dx, dz);
      const relAng = worldBearing - heading;
      const distFrac = Math.min(0.92, Math.hypot(dx, dz) / maxRadarRange);

      const bx = rx + Math.sin(relAng) * rad * distFrac;
      const by = ry - Math.cos(relAng) * rad * distFrac;

      ctx.fillStyle = (e === state.lockedTarget) ? HUD_AMBER : HUD_RED;
      ctx.beginPath();
      ctx.arc(bx, by, (e === state.lockedTarget) ? 3.4 : 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Plot active missiles
    for (let i = 0; i < state.missiles.length; i++) {
      const m = state.missiles[i];
      const dx = m.position.x - pBody.position.x;
      const dz = m.position.z - pBody.position.z;
      const worldBearing = Math.atan2(-dx, dz);
      const relAng = worldBearing - heading;
      const distFrac = Math.min(0.92, Math.hypot(dx, dz) / maxRadarRange);
      const bx = rx + Math.sin(relAng) * rad * distFrac;
      const by = ry - Math.cos(relAng) * rad * distFrac;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx - 1.5, by - 1.5, 3, 3);
    }

    ctx.restore();
  }
}
